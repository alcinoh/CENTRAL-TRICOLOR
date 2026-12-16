package br.com.centraltricolor.app.widget

import br.com.centraltricolor.app.BuildConfig
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.Locale
import javax.net.ssl.HttpsURLConnection

data class WidgetHttpResponse(
    val statusCode: Int,
    val body: String?,
    val etag: String?,
)

interface WidgetHttpTransport {
    @Throws(IOException::class)
    fun get(
        endpointUrl: String,
        ifNoneMatch: String?,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): WidgetHttpResponse
}

/**
 * Transporte padrão usando HttpURLConnection nativo do Android SDK (TLS obrigatório).
 */
class HttpUrlConnectionWidgetTransport : WidgetHttpTransport {
    override fun get(
        endpointUrl: String,
        ifNoneMatch: String?,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): WidgetHttpResponse {
        val url = URL(endpointUrl)
        if (!url.protocol.equals("https", ignoreCase = true)) {
            throw IOException("Conexão bloqueada: somente HTTPS com TLS é permitido.")
        }

        val rawConnection = url.openConnection()
        val connection = rawConnection as? HttpsURLConnection
            ?: throw IOException("Conexão TLS (HttpsURLConnection) obrigatória.")

        try {
            connection.requestMethod = "GET"
            connection.connectTimeout = connectTimeoutMs
            connection.readTimeout = readTimeoutMs
            connection.useCaches = false
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("User-Agent", USER_AGENT)
            val cleanEtag = ifNoneMatch?.trim()?.takeIf { it.isNotEmpty() }
            if (cleanEtag != null) {
                connection.setRequestProperty("If-None-Match", cleanEtag)
            }

            val statusCode = connection.responseCode
            val responseEtag = connection.getHeaderField("ETag")?.trim()?.takeIf { it.isNotEmpty() }

            if (statusCode == HttpURLConnection.HTTP_NOT_MODIFIED) {
                return WidgetHttpResponse(
                    statusCode = statusCode,
                    body = null,
                    etag = responseEtag,
                )
            }

            val stream = if (statusCode in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream
            }
            val body = stream?.let { readBoundedUtf8(it, MAX_RESPONSE_BYTES) }
            return WidgetHttpResponse(
                statusCode = statusCode,
                body = body,
                etag = responseEtag,
            )
        } finally {
            connection.disconnect()
        }
    }

    private fun readBoundedUtf8(input: java.io.InputStream, maxBytes: Int): String {
        BufferedInputStream(input).use { buffered ->
            val output = ByteArrayOutputStream()
            val chunk = ByteArray(4096)
            var totalRead = 0
            while (true) {
                val count = buffered.read(chunk)
                if (count == -1) break
                totalRead += count
                if (totalRead > maxBytes) {
                    throw IOException("Resposta do snapshot excedeu o limite seguro de $maxBytes bytes.")
                }
                output.write(chunk, 0, count)
            }
            return output.toString(StandardCharsets.UTF_8.name())
        }
    }

    companion object {
        private const val USER_AGENT = "CentralTricolorAndroidWidget/2.0"
        private const val MAX_RESPONSE_BYTES = 512 * 1024
    }
}

/**
 * Cliente HTTP da camada nativa do widget.
 * Consome exclusivamente GET ${BuildConfig.API_BASE_URL}/api/widget/snapshot sobre HTTPS com TLS,
 * timeout de 25s (conexão e leitura) e validação condicional via If-None-Match (ETag).
 */
class WidgetSnapshotFetcher(
    private val apiBaseUrl: String = BuildConfig.API_BASE_URL,
    private val transport: WidgetHttpTransport = HttpUrlConnectionWidgetTransport(),
) {
    fun fetchSnapshot(cachedEtag: String?): WidgetFetchResult {
        val endpointUrl = resolveSnapshotEndpointUrl(apiBaseUrl)
            ?: return WidgetFetchResult.MisconfiguredUrl(
                "URL HTTPS pública do backend BFF não configurada ou inválida."
            )

        val response = try {
            transport.get(
                endpointUrl = endpointUrl,
                ifNoneMatch = cachedEtag,
                connectTimeoutMs = CONNECT_TIMEOUT_MS,
                readTimeoutMs = READ_TIMEOUT_MS,
            )
        } catch (e: SocketTimeoutException) {
            return WidgetFetchResult.NetworkError(
                reason = "Tempo limite excedido ao consultar o backend BFF.",
                isTimeout = true,
            )
        } catch (e: IOException) {
            return WidgetFetchResult.NetworkError(
                reason = "Sem conexão ou falha de rede ao consultar o backend BFF.",
                isTimeout = false,
            )
        }

        return when (response.statusCode) {
            HttpURLConnection.HTTP_OK -> {
                val rawBody = response.body
                val parsed = WidgetSnapshotParser.parse(rawBody)
                if (rawBody.isNullOrBlank() || parsed == null) {
                    WidgetFetchResult.InvalidPayload(
                        "Snapshot recebido do BFF é inválido ou incompatível com schemaVersion 2.0."
                    )
                } else {
                    WidgetFetchResult.Success200(
                        rawJson = rawBody,
                        snapshot = parsed,
                        etag = response.etag,
                    )
                }
            }

            HttpURLConnection.HTTP_NOT_MODIFIED -> {
                WidgetFetchResult.NotModified304(etag = response.etag ?: cachedEtag)
            }

            else -> {
                WidgetFetchResult.HttpError(
                    statusCode = response.statusCode,
                    message = "Backend BFF retornou HTTP ${response.statusCode}.",
                )
            }
        }
    }

    companion object {
        const val SNAPSHOT_PATH = "/api/widget/snapshot"
        const val CONNECT_TIMEOUT_MS = 25_000
        const val READ_TIMEOUT_MS = 25_000

        private val PRIVATE_172_REGEX = Regex("^172\\.(1[6-9]|2\\d|3[0-1])\\..*")

        /**
         * Valida estritamente a URL base recebida (exclusivamente HTTPS público)
         * e retorna a URL canônica do endpoint /api/widget/snapshot.
         */
        fun resolveSnapshotEndpointUrl(rawBaseUrl: String?): String? {
            val trimmed = rawBaseUrl?.trim() ?: return null
            if (trimmed.isEmpty()) {
                return null
            }
            if (!trimmed.lowercase(Locale.ROOT).startsWith("https://")) {
                return null
            }

            val parsed = try {
                URI(trimmed)
            } catch (_: Exception) {
                return null
            }

            if (!"https".equals(parsed.scheme, ignoreCase = true)) {
                return null
            }
            if (parsed.userInfo != null || parsed.query != null || parsed.fragment != null) {
                return null
            }

            val host = parsed.host?.lowercase(Locale.ROOT) ?: return null
            if (isBlockedHost(host)) {
                return null
            }

            val normalizedBase = trimmed.trimEnd('/')
            return "$normalizedBase$SNAPSHOT_PATH"
        }

        private fun isBlockedHost(host: String): Boolean {
            if (host.isEmpty()) return true
            return host == "localhost" ||
                host.endsWith(".localhost") ||
                host.endsWith(".local") ||
                host == "127.0.0.1" ||
                host == "0.0.0.0" ||
                host == "::1" ||
                host == "[::1]" ||
                host.startsWith("10.") ||
                host.startsWith("192.168.") ||
                PRIVATE_172_REGEX.matches(host)
        }
    }
}
