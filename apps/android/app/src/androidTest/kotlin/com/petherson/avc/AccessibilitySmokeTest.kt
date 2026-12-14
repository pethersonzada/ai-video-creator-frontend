package com.petherson.avc

import android.os.SystemClock
import androidx.compose.ui.unit.dp
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import androidx.compose.ui.semantics.SemanticsProperties
import java.io.File
import org.junit.Rule
import org.junit.Test

class AccessibilitySmokeTest{
    @get:Rule val compose=createAndroidComposeRule<ComponentActivity>()
    @Test fun largerTextSelectionAndNavigation(){
        compose.setContent{AtelierTheme{NativeUi()}}
        val suspense=compose.onNodeWithText("Suspense")
        suspense.performScrollTo()
        suspense.assertIsNotSelected()
        suspense.assertHeightIsAtLeast(48.dp)
        val start=SystemClock.elapsedRealtime()
        suspense.performClick()
        suspense.assertIsSelected()
        val measured=SystemClock.elapsedRealtime()-start
        compose.onNodeWithContentDescription("Ideia do vídeo").assertIsDisplayed()
        compose.onNodeWithText("Opções avançadas").performScrollTo().performClick()
        compose.onNodeWithText("Partes").performScrollTo().assertIsDisplayed()
        val inst=InstrumentationRegistry.getInstrumentation()
        val root=inst.targetContext.filesDir
        val theme=if((inst.targetContext.resources.configuration.uiMode and 0x30)==0x20)"dark" else "light"
        File(root,"accessibility-$theme.txt").writeText("font_scale=${inst.targetContext.resources.configuration.fontScale}\nselected_semantics=PASS\ntouch_target_48dp=PASS\nselection_action_to_assertion_ms=$measured\n")
        inst.uiAutomation.takeScreenshot().let{bitmap->
            File(root,"accessibility-$theme.png").outputStream().use{bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}
            bitmap.recycle()
        }
    }
}
