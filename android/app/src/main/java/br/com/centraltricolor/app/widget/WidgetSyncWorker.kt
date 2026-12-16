package br.com.centraltricolor.app.widget

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequest
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class WidgetSyncOutcome(
    val status: WidgetSyncStatus,
    val shouldRetry: Boolean,
    val updatedSnapshot: Boolean,
)

/**
 * Orquestrador puro da sincronização do snapshot: coordena Fetcher + Store sem acoplar ao Android Runtime,
 * garantindo preservação do último snapshot válido em toda falha transitória.
 */
class WidgetSyncCoordinator(
    private val fetcher: WidgetSnapshotFetcher,
    private val store: WidgetSnapshotStore,
    private val clockEpochMs: () -> Long = { System.currentTimeMillis() },
) {
    fun syncNow(): WidgetSyncOutcome {
        val nowMs = clockEpochMs()
        val cachedEtag = store.getCachedEtag()

        return when (val result = fetcher.fetchSnapshot(cachedEtag)) {
            is WidgetFetchResult.Success200 -> {
                val saved = store.saveValidSnapshot(
                    rawJson = result.rawJson,
                    snapshot = result.snapshot,
                    etag = result.etag,
                    syncedAtEpochMs = nowMs,
                )
                if (saved) {
                    WidgetSyncOutcome(
                        status = WidgetSyncStatus.UPDATED,
                        shouldRetry = false,
                        updatedSnapshot = true,
                    )
                } else {
                    val status = store.recordFailurePreservingCache(
                        isNetworkError = false,
                        errorMessage = "Snapshot rejeitado na validação local de schema.",
                        attemptAtEpochMs = nowMs,
                    )
                    WidgetSyncOutcome(
                        status = status,
                        shouldRetry = false,
                        updatedSnapshot = false,
                    )
                }
            }

            is WidgetFetchResult.NotModified304 -> {
                store.recordNotModified(
                    etag = result.etag,
                    checkedAtEpochMs = nowMs,
                )
                WidgetSyncOutcome(
                    status = WidgetSyncStatus.NOT_MODIFIED,
                    shouldRetry = false,
                    updatedSnapshot = false,
                )
            }

            is WidgetFetchResult.NetworkError -> {
                val status = store.recordFailurePreservingCache(
                    isNetworkError = true,
                    errorMessage = result.reason,
                    attemptAtEpochMs = nowMs,
                )
                WidgetSyncOutcome(
                    status = status,
                    shouldRetry = true,
                    updatedSnapshot = false,
                )
            }

            is WidgetFetchResult.HttpError -> {
                val status = store.recordFailurePreservingCache(
                    isNetworkError = false,
                    errorMessage = result.message,
                    attemptAtEpochMs = nowMs,
                )
                val transientHttp = result.statusCode >= 500 || result.statusCode == 429
                WidgetSyncOutcome(
                    status = status,
                    shouldRetry = transientHttp,
                    updatedSnapshot = false,
                )
            }

            is WidgetFetchResult.InvalidPayload -> {
                val status = store.recordFailurePreservingCache(
                    isNetworkError = false,
                    errorMessage = result.reason,
                    attemptAtEpochMs = nowMs,
                )
                WidgetSyncOutcome(
                    status = status,
                    shouldRetry = false,
                    updatedSnapshot = false,
                )
            }

            is WidgetFetchResult.MisconfiguredUrl -> {
                val status = store.recordFailurePreservingCache(
                    isNetworkError = false,
                    errorMessage = result.reason,
                    attemptAtEpochMs = nowMs,
                )
                WidgetSyncOutcome(
                    status = status,
                    shouldRetry = false,
                    updatedSnapshot = false,
                )
            }
        }
    }
}

/**
 * CoroutineWorker responsável por sincronizar GET ${BuildConfig.API_BASE_URL}/api/widget/snapshot
 * com restrição de rede conectada, preservação do último snapshot válido e atualização da UI Glance.
 */
class WidgetSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val store = WidgetSnapshotStore(applicationContext)
        val fetcher = WidgetSnapshotFetcher()
        val coordinator = WidgetSyncCoordinator(fetcher = fetcher, store = store)

        val outcome = coordinator.syncNow()

        try {
            CentralTricolorGlanceWidget().updateAll(applicationContext)
        } catch (_: Exception) {
            // Não interrompe o worker se nenhum widget estiver fixado no launcher
        }

        if (outcome.shouldRetry && runAttemptCount < MAX_RETRY_ATTEMPTS) {
            Result.retry()
        } else {
            // Falhas definitivas ou limite de retentativas preservam o cache local sem marcar erro fatal em loop.
            Result.success()
        }
    }

    companion object {
        const val MAX_RETRY_ATTEMPTS = 3
    }
}

/**
 * Agendador central do WorkManager para o widget:
 * - Respeita o intervalo mínimo de 15 minutos imposto pelo Android para tarefas periódicas.
 * - Exige NetworkType.CONNECTED.
 * - Fornece atualização imediata sob demanda (OneTimeWorkRequest).
 */
object WidgetSyncScheduler {
    const val PERIODIC_WORK_NAME = "central_tricolor_widget_periodic_sync"
    const val IMMEDIATE_WORK_NAME = "central_tricolor_widget_immediate_sync"
    const val MINIMUM_PERIODIC_INTERVAL_MINUTES = 15L
    private const val BACKOFF_DELAY_SECONDS = 30L

    /**
     * Retorna null para modo manual (<= 0) ou o intervalo efetivo em minutos (>= 15).
     */
    fun computeEffectivePeriodicIntervalMinutes(requestedMinutes: Int): Long? {
        if (requestedMinutes <= 0) {
            return null
        }
        return maxOf(MINIMUM_PERIODIC_INTERVAL_MINUTES, requestedMinutes.toLong())
    }

    fun buildConnectedConstraints(): Constraints {
        return Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
    }

    fun buildPeriodicWorkRequest(requestedMinutes: Int): PeriodicWorkRequest? {
        val effectiveMinutes = computeEffectivePeriodicIntervalMinutes(requestedMinutes)
            ?: return null
        return PeriodicWorkRequestBuilder<WidgetSyncWorker>(
            effectiveMinutes,
            TimeUnit.MINUTES,
        )
            .setConstraints(buildConnectedConstraints())
            .setBackoffCriteria(
                BackoffPolicy.EXPONENTIAL,
                BACKOFF_DELAY_SECONDS,
                TimeUnit.SECONDS,
            )
            .addTag(PERIODIC_WORK_NAME)
            .build()
    }

    fun buildImmediateWorkRequest(): OneTimeWorkRequest {
        return OneTimeWorkRequestBuilder<WidgetSyncWorker>()
            .setConstraints(buildConnectedConstraints())
            .setBackoffCriteria(
                BackoffPolicy.EXPONENTIAL,
                BACKOFF_DELAY_SECONDS,
                TimeUnit.SECONDS,
            )
            .addTag(IMMEDIATE_WORK_NAME)
            .build()
    }

    fun schedulePeriodicSync(
        context: Context,
        requestedMinutes: Int = WidgetPreferences.DEFAULT_REFRESH_INTERVAL_MINUTES,
    ) {
        val workManager = WorkManager.getInstance(context.applicationContext)
        val request = buildPeriodicWorkRequest(requestedMinutes)
        if (request == null) {
            workManager.cancelUniqueWork(PERIODIC_WORK_NAME)
            return
        }
        workManager.enqueueUniquePeriodicWork(
            PERIODIC_WORK_NAME,
            ExistingPeriodicWorkPolicy.UPDATE,
            request,
        )
    }

    fun enqueueImmediateSync(context: Context) {
        val workManager = WorkManager.getInstance(context.applicationContext)
        workManager.enqueueUniqueWork(
            IMMEDIATE_WORK_NAME,
            ExistingWorkPolicy.REPLACE,
            buildImmediateWorkRequest(),
        )
    }

    fun cancelAll(context: Context) {
        val workManager = WorkManager.getInstance(context.applicationContext)
        workManager.cancelUniqueWork(PERIODIC_WORK_NAME)
        workManager.cancelUniqueWork(IMMEDIATE_WORK_NAME)
    }
}
