plugins {
    id("com.android.application")
}

fun twa(name: String): String = providers.gradleProperty("twa.$name").get()

val host = twa("host")
val launchUrl = "https://$host/"

// Signing comes from the environment only (GitHub Secrets in the release
// workflow). Without it the release build is left unsigned.
val keystorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")
val signed = !keystorePath.isNullOrBlank()

android {
    namespace = "bg.navigator.twa"
    compileSdk = 36

    defaultConfig {
        applicationId = twa("applicationId")
        minSdk = 24
        targetSdk = 36
        versionCode = twa("versionCode").toInt()
        versionName = twa("versionName")

        manifestPlaceholders["hostName"] = host
        manifestPlaceholders["launchUrl"] = launchUrl

        resValue("string", "launchUrl", launchUrl)
        resValue(
            "string",
            "assetStatements",
            "[{\\\"relation\\\": [\\\"delegate_permission/common.handle_all_urls\\\"], " +
                "\\\"target\\\": {\\\"namespace\\\": \\\"web\\\", \\\"site\\\": \\\"https://$host\\\"}}]"
        )
    }

    buildFeatures {
        resValues = true
        buildConfig = false
    }

    signingConfigs {
        if (signed) {
            create("release") {
                storeFile = file(keystorePath!!)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (signed) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
    implementation("com.google.androidbrowserhelper:locationdelegation:1.1.2")
}
