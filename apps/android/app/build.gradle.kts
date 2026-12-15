plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
val offlinePreview = providers.gradleProperty("avcOfflinePreview").orNull == "true"
val localOwner = providers.gradleProperty("avcLocalOwner").orNull == "true"
require(!(localOwner && offlinePreview))
android {
    namespace = "com.petherson.avc"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.petherson.avc"
        minSdk = 26
        targetSdk = 35
        versionCode = 33
        versionName = "0.1.1-native"
        resValue("string", "app_name", "AI Video Creator")
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes {
        debug { applicationIdSuffix = if(localOwner) ".nativepreview.localowner" else if(offlinePreview) ".nativepreview.offline.p2" else ".nativepreview"; versionNameSuffix = if(localOwner) "-local-owner" else if(offlinePreview) "-offline-p2" else "-preview"; resValue("string", "app_name", if(localOwner) "AVC Primeiro Vídeo" else if(offlinePreview) "AVC Mesa de Montagem P2" else "AVC Native Preview") }
        release { isMinifyEnabled = false }
    }
    if(offlinePreview) sourceSets.getByName("debug").manifest.srcFile("src/offlinePreview/AndroidManifest.xml")
    buildFeatures { compose = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation(project(":core:platform"))
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.navigation:navigation-compose:2.8.5")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    debugImplementation("androidx.compose.ui:ui-tooling")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation(platform("androidx.compose:compose-bom:2024.12.01"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:rules:1.6.1")
}
