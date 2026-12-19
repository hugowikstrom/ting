plugins {
    id("com.android.application")
}

android {
    namespace = "com.nattviken.ting"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.nattviken.ting"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
}
