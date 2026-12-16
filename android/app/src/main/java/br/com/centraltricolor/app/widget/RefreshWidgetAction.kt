package br.com.centraltricolor.app.widget

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Ação de atualização manual por toque no widget CENTRAL TRICOLOR.
 * Executa sincronização imediata contra GET ${BuildConfig.API_BASE_URL}/api/widget/snapshot,
 * preserva o último snapshot válido em caso de falha e re-renderiza todos os widgets ativos.
 */
class RefreshWidgetAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters,
    ) {
        val appContext = context.applicationContext
        withContext(Dispatchers.IO) {
            val store = WidgetSnapshotStore(appContext)
            val fetcher = WidgetSnapshotFetcher()
            val coordinator = WidgetSyncCoordinator(fetcher = fetcher, store = store)
            coordinator.syncNow()

            // Garante agendamento periódico coerente com as preferências salvas (>= 15 min ou manual)
            WidgetSyncScheduler.schedulePeriodicSync(
                context = appContext,
                requestedMinutes = store.loadPreferences().refreshIntervalMinutes,
            )
        }

        try {
            CentralTricolorGlanceWidget().updateAll(appContext)
        } catch (_: Exception) {
            // Falha transitória do AppWidgetManager não deve derrubar o processo
        }
    }
}
