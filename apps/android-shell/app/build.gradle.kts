import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

fun propOrEnv(name: String, default: String): String {
    val fromCmd = project.findProperty(name)?.toString()?.trim().orEmpty()
    if (fromCmd.isNotEmpty()) return fromCmd
    val fromEnv = System.getenv(name)?.trim().orEmpty()
    if (fromEnv.isNotEmpty()) return fromEnv
    val fromLocal = localProps.getProperty(name)?.trim().orEmpty()
    if (fromLocal.isNotEmpty()) return fromLocal
    return default
}

fun escapeBuildConfigString(value: String): String =
    value.replace("\\", "\\\\").replace("\"", "\\\"")

val startUrl = propOrEnv("START_URL", "https://chetmedia.com")
val tvStartUrl = propOrEnv("TV_START_URL", "https://chetmedia.com/tv")

// Defaults for local/debug. CI / release override via -P or env:
// ANDROID_VERSION_CODE, ANDROID_VERSION_NAME (or VERSION_CODE / VERSION_NAME).
val appVersionCode =
    propOrEnv("ANDROID_VERSION_CODE", propOrEnv("VERSION_CODE", "3")).toIntOrNull()
        ?: 3
val appVersionName = propOrEnv("ANDROID_VERSION_NAME", propOrEnv("VERSION_NAME", "0.2.1"))

// Release signing — CI secrets / local env only. Never commit keystore or passwords.
// ANDROID_KEYSTORE_PATH | ANDROID_KEYSTORE_PASSWORD | ANDROID_KEY_ALIAS | ANDROID_KEY_PASSWORD
val keystorePath = propOrEnv("ANDROID_KEYSTORE_PATH", "")
val keystorePassword = propOrEnv("ANDROID_KEYSTORE_PASSWORD", "")
val keyAlias = propOrEnv("ANDROID_KEY_ALIAS", "")
val keyPassword = propOrEnv("ANDROID_KEY_PASSWORD", "")
val hasReleaseSigning =
    keystorePath.isNotEmpty() &&
        keystorePassword.isNotEmpty() &&
        keyAlias.isNotEmpty() &&
        keyPassword.isNotEmpty() &&
        file(keystorePath).isFile

android {
    namespace = "com.chetmedia.shell"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.chetmedia.shell"
        minSdk = 24
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName

        buildConfigField(
            "String",
            "START_URL",
            "\"${escapeBuildConfigString(startUrl)}\"",
        )
        buildConfigField(
            "String",
            "TV_START_URL",
            "\"${escapeBuildConfigString(tvStartUrl)}\"",
        )
        buildConfigField("String", "UA_SUFFIX", "\"ChetMediaShell/$appVersionCode\"")
        buildConfigField("String", "UA_SUFFIX_TV", "\"ChetMediaTVShell/$appVersionCode\"")
        // Public Releases API (no token). Empty disables in-app updater (e.g. future Play flavor).
        val updateApi =
            propOrEnv(
                "UPDATE_RELEASES_API",
                "https://api.github.com/repos/Nanda070/chetmedia.com/releases/latest",
            )
        buildConfigField(
            "String",
            "UPDATE_RELEASES_API",
            "\"${escapeBuildConfigString(updateApi)}\"",
        )
        buildConfigField(
            "boolean",
            "ENABLE_SIDELOAD_UPDATER",
            propOrEnv("ENABLE_SIDELOAD_UPDATER", "true"),
        )
        // Third-party cookies help iframe video providers in WebView; disable via
        // -PACCEPT_THIRD_PARTY_COOKIES=false if a build must stay first-party only.
        buildConfigField(
            "boolean",
            "ACCEPT_THIRD_PARTY_COOKIES",
            propOrEnv("ACCEPT_THIRD_PARTY_COOKIES", "true"),
        )
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            // Capture before create{} — inside the SigningConfig receiver, bare
            // keyAlias/keyPassword resolve to empty getters (Kotlin DSL shadowing).
            val releaseStorePassword = keystorePassword
            val releaseKeyAlias = keyAlias
            val releaseKeyPassword = keyPassword
            create("release") {
                storeFile = file(keystorePath)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
