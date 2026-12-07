import groovy.json.JsonSlurper

// Versão única: o app segue a versão do OpenMonetis (package.json na raiz do repositório).
val openMonetisVersion: String = run {
    val packageJson = rootProject.file("../package.json")
    @Suppress("UNCHECKED_CAST")
    ((JsonSlurper().parse(packageJson) as Map<String, Any>)["version"] as String)
}
val openMonetisVersionCode: Int = openMonetisVersion
    .split(".")
    .map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
    .let { (major, minor, patch) -> major * 10000 + minor * 100 + patch }

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.hilt.android)
    alias(libs.plugins.ksp)
}

android {
    namespace = "br.com.openmonetis.companion"
    compileSdk = 35

    defaultConfig {
        // App único: interface completa do OpenMonetis (WebView) + captura de notificações.
        applicationId = "br.com.openmonetis.app"
        minSdk = 31 // Android 12
        targetSdk = 35
        versionCode = openMonetisVersionCode
        versionName = openMonetisVersion

        // URL do servidor já preenchida no primeiro acesso (opcional):
        // ./gradlew assembleDebug -Popenmonetis.serverUrl=https://financas.exemplo.com
        val defaultServerUrl = (project.findProperty("openmonetis.serverUrl") as String?) ?: ""
        buildConfigField("String", "DEFAULT_SERVER_URL", "\"$defaultServerUrl\"")

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("release") {
            storeFile = file(project.findProperty("android.injected.signing.store.file") ?: "keystore.jks")
            storePassword = project.findProperty("android.injected.signing.store.password") as String?
            keyAlias = project.findProperty("android.injected.signing.key.alias") as String?
            keyPassword = project.findProperty("android.injected.signing.key.password") as String?
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
            // Sem applicationIdSuffix: o retorno do login Google (intent://) aponta para
            // o pacote br.com.openmonetis.app, então debug e release usam o mesmo id.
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
        compose = true
        buildConfig = true
    }
}

dependencies {
    // Core Android
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    // Compose
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.material.icons.extended)
    debugImplementation(libs.androidx.ui.tooling)
    debugImplementation(libs.androidx.ui.test.manifest)

    // Navigation
    implementation(libs.androidx.navigation.compose)

    // Hilt
    implementation(libs.hilt.android)
    ksp(libs.hilt.android.compiler)
    implementation(libs.hilt.navigation.compose)
    implementation(libs.hilt.work)
    ksp(libs.hilt.compiler)

    // Room
    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)

    // Network
    implementation(libs.retrofit)
    implementation(libs.retrofit.converter.gson)
    implementation(libs.okhttp)
    implementation(libs.okhttp.logging)

    // WorkManager
    implementation(libs.work.runtime.ktx)

    // DataStore & Security
    implementation(libs.datastore.preferences)
    implementation(libs.security.crypto)

    // Coroutines
    implementation(libs.kotlinx.coroutines.android)

    // WebView do OpenMonetis + login Google por Custom Tab
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.browser)

    // Accompanist
    implementation(libs.accompanist.drawablepainter)

    // Tests
    testImplementation("junit:junit:4.13.2")
}
