package br.com.centraltricolor.app.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import br.com.centraltricolor.app.R

/**
 * Widget nativo da CENTRAL TRICOLOR em Jetpack Glance.
 * Suporta redimensionamento responsivo em 3 layouts:
 * - Compacto 2×2
 * - Clássico 4×2
 * - Completo 4×4
 */
class CentralTricolorGlanceWidget : GlanceAppWidget() {

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(
            COMPACT_2X2_SIZE,
            CLASSIC_4X2_SIZE,
            COMPLETE_4X4_SIZE,
        )
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val storedState = WidgetSnapshotStore(context.applicationContext).loadState()
        val model = WidgetPresentation.buildDisplayModel(storedState)

        provideContent {
            val size = LocalSize.current
            val appContext = LocalContext.current
            val tier = WidgetPresentation.classifySizeTier(
                widthDp = size.width.value,
                heightDp = size.height.value,
            )

            CentralTricolorWidgetRoot(
                context = appContext,
                model = model,
                tier = tier,
            )
        }
    }

    companion object {
        val COMPACT_2X2_SIZE = DpSize(110.dp, 110.dp)
        val CLASSIC_4X2_SIZE = DpSize(250.dp, 110.dp)
        val COMPLETE_4X4_SIZE = DpSize(250.dp, 250.dp)
    }
}

@Composable
private fun CentralTricolorWidgetRoot(
    context: Context,
    model: WidgetDisplayModel,
    tier: WidgetSizeTier,
) {
    val palette = model.palette
    val openPrimaryAction = buildDeepLinkAction(context, model.primaryDeepLink)

    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(Color(palette.surfaceHex))
            .cornerRadius(20.dp)
            .clickable(openPrimaryAction),
    ) {
        TricolorTopStripe(palette = palette)

        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            WidgetHeaderBar(
                model = model,
                compact = tier == WidgetSizeTier.COMPACT_2X2,
            )

            Spacer(modifier = GlanceModifier.height(6.dp))

            when (tier) {
                WidgetSizeTier.COMPACT_2X2 -> Compact2x2Content(model = model)
                WidgetSizeTier.CLASSIC_4X2 -> Classic4x2Content(model = model)
                WidgetSizeTier.COMPLETE_4X4 -> Complete4x4Content(
                    context = context,
                    model = model,
                )
            }
        }
    }
}

@Composable
private fun TricolorTopStripe(palette: WidgetPalette) {
    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .height(3.dp),
    ) {
        Box(
            modifier = GlanceModifier
                .defaultWeight()
                .height(3.dp)
                .background(Color(palette.accentRedHex)),
        ) {}
        Box(
            modifier = GlanceModifier
                .defaultWeight()
                .height(3.dp)
                .background(Color(palette.stripeWhiteHex)),
        ) {}
        Box(
            modifier = GlanceModifier
                .defaultWeight()
                .height(3.dp)
                .background(Color(palette.stripeBlackHex)),
        ) {}
    }
}

@Composable
private fun WidgetHeaderBar(
    model: WidgetDisplayModel,
    compact: Boolean,
) {
    val palette = model.palette
    Row(
        modifier = GlanceModifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(
            provider = ImageProvider(R.drawable.ic_spfc_widget_crest),
            contentDescription = "Escudo oficial do São Paulo Futebol Clube",
            contentScale = ContentScale.Fit,
            modifier = GlanceModifier.size(if (compact) 20.dp else 22.dp),
        )

        Spacer(modifier = GlanceModifier.width(6.dp))

        Text(
            text = if (compact) "SPFC" else "CENTRAL TRICOLOR",
            style = TextStyle(
                color = ColorProvider(Color(palette.primaryTextHex)),
                fontSize = if (compact) 11.sp else 12.sp,
                fontWeight = FontWeight.Bold,
            ),
            maxLines = 1,
            modifier = GlanceModifier.defaultWeight(),
        )

        if (!compact) {
            Text(
                text = model.headerTag,
                style = TextStyle(
                    color = ColorProvider(
                        Color(if (model.isLive) palette.accentRedHex else palette.mutedTextHex)
                    ),
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
            )
            Spacer(modifier = GlanceModifier.width(8.dp))
        }

        Box(
            modifier = GlanceModifier
                .background(Color(palette.cardHex))
                .cornerRadius(8.dp)
                .padding(horizontal = 7.dp, vertical = 3.dp)
                .clickable(actionRunCallback<RefreshWidgetAction>()),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "↻",
                style = TextStyle(
                    color = ColorProvider(Color(palette.primaryTextHex)),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun Compact2x2Content(model: WidgetDisplayModel) {
    val palette = model.palette
    Column(
        modifier = GlanceModifier.fillMaxSize(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = model.primaryHeading,
            style = TextStyle(
                color = ColorProvider(
                    Color(if (model.isLive) palette.accentRedHex else palette.mutedTextHex)
                ),
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
            ),
            maxLines = 1,
        )

        Spacer(modifier = GlanceModifier.height(3.dp))

        Text(
            text = model.primaryMatchup,
            style = TextStyle(
                color = ColorProvider(Color(palette.primaryTextHex)),
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
            ),
            maxLines = 2,
        )

        Spacer(modifier = GlanceModifier.height(4.dp))

        Text(
            text = model.primaryRightBadge,
            style = TextStyle(
                color = ColorProvider(
                    Color(if (model.isLive) palette.accentRedHex else palette.secondaryTextHex)
                ),
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
            ),
            maxLines = 1,
        )
    }
}

@Composable
private fun Classic4x2Content(model: WidgetDisplayModel) {
    val palette = model.palette
    Column(modifier = GlanceModifier.fillMaxSize()) {
        Row(
            modifier = GlanceModifier
                .fillMaxWidth()
                .background(Color(palette.cardHex))
                .cornerRadius(12.dp)
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = GlanceModifier.defaultWeight()) {
                Text(
                    text = model.primaryHeading,
                    style = TextStyle(
                        color = ColorProvider(
                            Color(if (model.isLive) palette.accentRedHex else palette.mutedTextHex)
                        ),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                )
                Spacer(modifier = GlanceModifier.height(2.dp))
                Text(
                    text = model.primaryMatchup,
                    style = TextStyle(
                        color = ColorProvider(Color(palette.primaryTextHex)),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                )
                model.primaryCompetitionLine?.let { comp ->
                    Spacer(modifier = GlanceModifier.height(2.dp))
                    Text(
                        text = comp,
                        style = TextStyle(
                            color = ColorProvider(Color(palette.mutedTextHex)),
                            fontSize = 10.sp,
                        ),
                        maxLines = 1,
                    )
                }
            }

            Spacer(modifier = GlanceModifier.width(8.dp))

            Box(
                modifier = GlanceModifier
                    .background(Color(if (model.isLive) palette.accentRedHex else palette.surfaceHex))
                    .cornerRadius(8.dp)
                    .padding(horizontal = 8.dp, vertical = 5.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = model.primaryRightBadge,
                    style = TextStyle(
                        color = ColorProvider(Color(palette.primaryTextHex)),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                )
            }
        }

        Spacer(modifier = GlanceModifier.height(6.dp))

        val secondaryLine = model.confirmedBroadcastLine
            ?: model.lastResultLine
            ?: model.syncStatusFooter

        Text(
            text = secondaryLine,
            style = TextStyle(
                color = ColorProvider(Color(palette.secondaryTextHex)),
                fontSize = 10.sp,
            ),
            maxLines = 1,
        )

        if (model.confirmedBroadcastLine != null && model.lastResultLine != null) {
            Spacer(modifier = GlanceModifier.height(2.dp))
            Text(
                text = model.lastResultLine,
                style = TextStyle(
                    color = ColorProvider(Color(palette.mutedTextHex)),
                    fontSize = 10.sp,
                ),
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun Complete4x4Content(
    context: Context,
    model: WidgetDisplayModel,
) {
    val palette = model.palette
    Column(modifier = GlanceModifier.fillMaxSize()) {
        // Bloco principal: Ao vivo ou Próximo Jogo
        Column(
            modifier = GlanceModifier
                .fillMaxWidth()
                .background(Color(palette.cardHex))
                .cornerRadius(12.dp)
                .padding(horizontal = 10.dp, vertical = 8.dp),
        ) {
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = model.primaryHeading,
                    style = TextStyle(
                        color = ColorProvider(
                            Color(if (model.isLive) palette.accentRedHex else palette.mutedTextHex)
                        ),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                    modifier = GlanceModifier.defaultWeight(),
                )
                Text(
                    text = model.primaryRightBadge,
                    style = TextStyle(
                        color = ColorProvider(
                            Color(if (model.isLive) palette.accentRedHex else palette.primaryTextHex)
                        ),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                )
            }

            Spacer(modifier = GlanceModifier.height(3.dp))

            Text(
                text = model.primaryMatchup,
                style = TextStyle(
                    color = ColorProvider(Color(palette.primaryTextHex)),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
            )

            model.primaryCompetitionLine?.let { comp ->
                Spacer(modifier = GlanceModifier.height(2.dp))
                Text(
                    text = comp,
                    style = TextStyle(
                        color = ColorProvider(Color(palette.mutedTextHex)),
                        fontSize = 10.sp,
                    ),
                    maxLines = 1,
                )
            }

            model.confirmedBroadcastLine?.let { tv ->
                Spacer(modifier = GlanceModifier.height(3.dp))
                Text(
                    text = tv,
                    style = TextStyle(
                        color = ColorProvider(Color(palette.secondaryTextHex)),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                    ),
                    maxLines = 1,
                )
            }
        }

        // Bloco de Último Resultado (quando distinto do bloco principal)
        model.lastResultLine?.let { lastLine ->
            Spacer(modifier = GlanceModifier.height(6.dp))
            Box(
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .background(Color(palette.cardHex))
                    .cornerRadius(10.dp)
                    .padding(horizontal = 10.dp, vertical = 6.dp)
                    .clickable(buildDeepLinkAction(context, model.jogosDeepLink)),
            ) {
                Text(
                    text = lastLine,
                    style = TextStyle(
                        color = ColorProvider(Color(palette.secondaryTextHex)),
                        fontSize = 11.sp,
                    ),
                    maxLines = 1,
                )
            }
        }

        // Bloco de Classificação (rotulada honestamente com ano / final se encerrada)
        if (model.showStandingsBlock && model.standingsValue != null) {
            Spacer(modifier = GlanceModifier.height(6.dp))
            Row(
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .background(Color(palette.cardHex))
                    .cornerRadius(10.dp)
                    .padding(horizontal = 10.dp, vertical = 6.dp)
                    .clickable(buildDeepLinkAction(context, model.classificacaoDeepLink)),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = model.standingsHeading,
                    style = TextStyle(
                        color = ColorProvider(Color(palette.mutedTextHex)),
                        fontSize = 10.sp,
                    ),
                    maxLines = 1,
                    modifier = GlanceModifier.defaultWeight(),
                )
                Text(
                    text = model.standingsValue,
                    style = TextStyle(
                        color = ColorProvider(Color(palette.primaryTextHex)),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    maxLines = 1,
                )
            }
        }

        Spacer(modifier = GlanceModifier.defaultWeight())

        // Atalhos rápidos com deep links + status da sincronização
        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ShortcutChip(
                label = "Jogos",
                palette = palette,
                action = buildDeepLinkAction(context, model.jogosDeepLink),
            )
            Spacer(modifier = GlanceModifier.width(6.dp))
            ShortcutChip(
                label = "Tabela",
                palette = palette,
                action = buildDeepLinkAction(context, model.classificacaoDeepLink),
            )
            Spacer(modifier = GlanceModifier.width(6.dp))
            ShortcutChip(
                label = "Ao vivo",
                palette = palette,
                highlight = model.isLive,
                action = buildDeepLinkAction(context, model.aoVivoDeepLink),
            )
        }

        Spacer(modifier = GlanceModifier.height(4.dp))

        Text(
            text = model.syncStatusFooter,
            style = TextStyle(
                color = ColorProvider(Color(palette.mutedTextHex)),
                fontSize = 9.sp,
            ),
            maxLines = 1,
        )
    }
}

@Composable
private fun ShortcutChip(
    label: String,
    palette: WidgetPalette,
    action: Action,
    highlight: Boolean = false,
) {
    Box(
        modifier = GlanceModifier
            .background(Color(if (highlight) palette.accentRedHex else palette.cardHex))
            .cornerRadius(8.dp)
            .padding(horizontal = 9.dp, vertical = 5.dp)
            .clickable(action),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = TextStyle(
                color = ColorProvider(Color(palette.primaryTextHex)),
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
            ),
            maxLines = 1,
        )
    }
}

private fun buildDeepLinkAction(context: Context, deepLink: String): Action {
    val safeTarget = if (deepLink.startsWith("centraltricolor://")) {
        deepLink
    } else {
        "centraltricolor://inicio"
    }
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(safeTarget)).apply {
        setPackage(context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    return actionStartActivity(intent)
}
