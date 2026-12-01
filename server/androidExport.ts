import zlib from 'node:zlib';

interface ZipEntry {
  name: string;
  content: Buffer;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.content;
    const compressed = zlib.deflateRawSync(uncompressed);
    const crc = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function buildAndroidMedia3ProjectZip(): Buffer {
  const files: Array<{ name: string; text: string }> = [
    {
      name: 'KinoStream-Android/README.md',
      text: `# KinoStream Native Android (Media3 ExoPlayer + FFmpeg + SMB/WebDAV)

Open the \`KinoStream-Android\` folder in Android Studio Ladybug+ to compile a native APK.

## Included Architecture
- **AndroidX Media3 ExoPlayer**: Hardware-accelerated H.264, HEVC, VP9, AV1 playback.
- **NextLib FFmpeg Extension**: Software fallback decoding for MKV, AVI, TS, AC-3, E-AC-3, DTS, FLAC, ALAC, Opus, and Vorbis.
- **SMB2/3 & WebDAV DataSource**: Custom \`DataSource.Factory\` streaming byte-ranges directly from NAS file shares without full-file downloads.
- **Jetpack Compose UI**: Thumb-ergonomic Material 3 dark cinema interface.
`,
    },
    {
      name: 'KinoStream-Android/app/build.gradle.kts',
      text: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "app.kinostream.player"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.kinostream.player"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildFeatures {
        compose = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    val media3Version = "1.5.1"
    implementation("androidx.media3:media3-exoplayer:\$media3Version")
    implementation("androidx.media3:media3-exoplayer-hls:\$media3Version")
    implementation("androidx.media3:media3-exoplayer-dash:\$media3Version")
    implementation("androidx.media3:media3-ui:\$media3Version")
    implementation("androidx.media3:media3-session:\$media3Version")

    // NextLib FFmpeg decoder extension for AC-3, DTS, FLAC, Vorbis, HEVC, MKV
    implementation("io.github.anilbeesetti:nextlib-media3ext:0.8.2")

    // SMB (CIFS) & WebDAV / HTTP file server clients
    implementation("eu.agno3.jcifs:jcifs-ng:2.1.10")
    implementation("com.github.thegrizzlylabs:sardine-android:0.9")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // Jetpack Compose
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.9.3")
}
`,
    },
    {
      name: 'KinoStream-Android/app/src/main/AndroidManifest.xml',
      text: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />
    <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />

    <application
        android:allowBackup="true"
        android:label="KinoStream"
        android:usesCleartextTraffic="true"
        android:theme="@android:style/Theme.Material.NoActionBar">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize"
            android:supportsPictureInPicture="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    },
    {
      name: 'KinoStream-Android/app/src/main/java/app/kinostream/player/UniversalPlayerEngine.kt',
      text: `package app.kinostream.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.NextRenderersFactory

@OptIn(UnstableApi::class)
object UniversalPlayerEngine {

    fun createPlayer(
        context: Context,
        serverConfig: FileServerConfig? = null,
    ): ExoPlayer {
        // NextRenderersFactory wraps MediaCodec hardware decoders and automatically
        // falls back to FFmpeg software decoders for AC-3, E-AC-3, DTS, TrueHD,
        // FLAC, ALAC, Opus, Vorbis, HEVC, AV1, VP9, and MPEG-4.
        val renderersFactory = NextRenderersFactory(context)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)

        val dataSourceFactory = FileServerDataSourceFactory(context, serverConfig)

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()

        return ExoPlayer.Builder(context, renderersFactory)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setTrackSelectionParameters(
                TrackSelectionParameters.Builder(context)
                    .setPreferredAudioLanguage("eng")
                    .build()
            )
            .build()
    }

    fun buildMediaItem(uri: String, title: String): MediaItem {
        return MediaItem.Builder()
            .setUri(uri)
            .setMediaMetadata(
                androidx.media3.common.MediaMetadata.Builder()
                    .setTitle(title)
                    .build()
            )
            .build()
    }
}
`,
    },
    {
      name: 'KinoStream-Android/app/src/main/java/app/kinostream/player/FileServerRepository.kt',
      text: `package app.kinostream.player

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import jcifs.CIFSContext
import jcifs.config.PropertyConfiguration
import jcifs.context.BaseContext
import jcifs.smb.NtlmPasswordAuthenticator
import jcifs.smb.SmbFile
import jcifs.smb.SmbRandomAccessFile
import java.io.EOFException
import java.util.Properties

enum class ServerProtocol { SMB, WEBDAV, HTTP_INDEX }

data class FileServerConfig(
    val id: String,
    val name: String,
    val protocol: ServerProtocol,
    val baseUrl: String,
    val username: String = "",
    val password: String = "",
)

@OptIn(UnstableApi::class)
class FileServerDataSourceFactory(
    private val context: Context,
    private val config: FileServerConfig?,
) : DataSource.Factory {
    override fun createDataSource(): DataSource {
        return if (config?.protocol == ServerProtocol.SMB) {
            SmbSeekableDataSource(config)
        } else {
            val headers = mutableMapOf<String, String>()
            if (!config?.username.isNullOrBlank()) {
                val creds = "\${config!!.username}:\${config.password}"
                val encoded = android.util.Base64.encodeToString(creds.toByteArray(), android.util.Base64.NO_WRAP)
                headers["Authorization"] = "Basic \$encoded"
            }
            DefaultHttpDataSource.Factory()
                .setDefaultRequestProperties(headers)
                .setAllowCrossProtocolRedirects(true)
                .createDataSource()
        }
    }
}

@OptIn(UnstableApi::class)
class SmbSeekableDataSource(
    private val config: FileServerConfig,
) : BaseDataSource(true) {
    private var raf: SmbRandomAccessFile? = null
    private var uri: Uri? = null
    private var bytesRemaining: Long = 0

    override fun open(dataSpec: DataSpec): Long {
        uri = dataSpec.uri
        transferInitializing(dataSpec)
        val props = Properties().apply {
            setProperty("jcifs.smb.client.minVersion", "SMB202")
            setProperty("jcifs.smb.client.maxVersion", "SMB311")
        }
        val baseContext: CIFSContext = BaseContext(PropertyConfiguration(props))
        val authed = if (config.username.isNotBlank()) {
            baseContext.withCredentials(NtlmPasswordAuthenticator(null, config.username, config.password))
        } else {
            baseContext.withAnonymousCredentials()
        }
        val smbFile = SmbFile(dataSpec.uri.toString(), authed)
        val fileLen = smbFile.length()
        val randomAccess = SmbRandomAccessFile(smbFile, "r")
        randomAccess.seek(dataSpec.position)
        raf = randomAccess
        bytesRemaining = if (dataSpec.length != C.LENGTH_UNSET.toLong()) {
            dataSpec.length
        } else {
            fileLen - dataSpec.position
        }
        transferStarted(dataSpec)
        return bytesRemaining
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0
        if (bytesRemaining == 0L) return C.RESULT_END_OF_INPUT
        val toRead = minOf(length.toLong(), bytesRemaining).toInt()
        val readCount = raf?.read(buffer, offset, toRead) ?: throw EOFException()
        if (readCount == -1) return C.RESULT_END_OF_INPUT
        bytesRemaining -= readCount
        bytesTransferred(readCount)
        return readCount
    }

    override fun getUri(): Uri? = uri

    override fun close() {
        uri = null
        try {
            raf?.close()
        } finally {
            raf = null
            transferEnded()
        }
    }
}
`,
    },
    {
      name: 'KinoStream-Android/app/src/main/java/app/kinostream/player/MainActivity.kt',
      text: `package app.kinostream.player

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.ui.PlayerView

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val player = remember { UniversalPlayerEngine.createPlayer(this) }
            DisposableEffect(Unit) {
                onDispose { player.release() }
            }
            Surface(
                modifier = Modifier.fillMaxSize().background(Color(0xFF0B0C0E)),
                color = Color(0xFF0B0C0E)
            ) {
                Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
                    Text(
                        text = "KinoStream Universal Player",
                        style = MaterialTheme.typography.headlineSmall,
                        color = Color(0xFFF4F4F5)
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                this.player = player
                                useController = true
                            }
                        },
                        modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f)
                    )
                }
            }
        }
    }
}
`,
    },
  ];

  return createZipBuffer(
    files.map((f) => ({
      name: f.name,
      content: Buffer.from(f.text, 'utf8'),
    })),
  );
}
