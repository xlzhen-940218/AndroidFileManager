plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val syncWebAssets by tasks.registering {
    val rootWebDir = rootProject.projectDir.parentFile
    val targetWebDir = file("src/main/assets/web")

    doLast {
        targetWebDir.mkdirs()
        val indexSrc = File(rootWebDir, "templates/index.html")
        if (indexSrc.exists()) {
            val html = indexSrc.readText(Charsets.UTF_8)
                .replace(Regex("""\{\{\s*url_for\('static',\s*filename=['"]([^'"]+)['"]\)\s*\}\}"""), "/static/$1")
            File(targetWebDir, "index.html").writeText(html, Charsets.UTF_8)
        }
        val staticSrc = File(rootWebDir, "static")
        if (staticSrc.exists()) {
            staticSrc.copyRecursively(File(targetWebDir, "static"), overwrite = true)
        }
    }
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

android {
    namespace = "com.androidfilemanager.server"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.androidfilemanager.server"
        minSdk = 24
        targetSdk = 35
        versionCode = (project.findProperty("APP_VERSION_CODE") as String?)?.toIntOrNull() ?: 1
        versionName = (project.findProperty("APP_VERSION_NAME") as String?) ?: "1.0.0"
    }

    signingConfigs {
        create("release") {
            val ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
                storeFile = file(ksPath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: "android"
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "afm"
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: "android"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            signingConfig = if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        viewBinding = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.constraintlayout:constraintlayout:2.2.0")
    implementation("org.nanohttpd:nanohttpd:2.3.1")
}
