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
val appVersionCode = 2
val appVersionName = "0.2.0"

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

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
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
