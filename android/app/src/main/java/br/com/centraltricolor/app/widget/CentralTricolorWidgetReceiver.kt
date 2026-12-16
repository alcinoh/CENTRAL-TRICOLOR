package br.com.centraltricolor.app.widget

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver

/**
 * BroadcastReceiver do widget nativo da CENTRAL TRICOLOR.
 * Gerencia ciclo de vida do agendamento WorkManager ao adicionar/remover o widget da tela inicial.
 */
class CentralTricolorWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CentralTricolorGlanceWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        val appContext = context.applicationContext
        val prefs = WidgetSnapshotStore(appContext).loadPreferences()
        WidgetSyncScheduler.schedulePeriodicSync(
            context = appContext,
            requestedMinutes = prefs.refreshIntervalMinutes,
        )
        WidgetSyncScheduler.enqueueImmediateSync(appContext)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        WidgetSyncScheduler.cancelAll(context.applicationContext)
    }
}
