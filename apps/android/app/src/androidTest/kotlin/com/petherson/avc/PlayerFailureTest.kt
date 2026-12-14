package com.petherson.avc

import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import java.io.File
import org.junit.Rule
import org.junit.Test

class PlayerFailureTest {
    @get:Rule val compose=createAndroidComposeRule<ComponentActivity>()
    @Test fun missingVideoShowsRecoverableErrorInsteadOfInfiniteSpinner(){
        val bad=File(compose.activity.cacheDir,"missing-test-video.mp4")
        check(!bad.exists())
        compose.setContent{AtelierTheme{LocalVideoPlayer(Uri.fromFile(bad))}}
        compose.waitUntil(timeoutMillis=10000){compose.onAllNodes(hasText("Não foi possível reproduzir o vídeo.")).fetchSemanticsNodes().isNotEmpty()}
        compose.onNodeWithText("Tentar novamente").assertIsDisplayed()
    }
}
