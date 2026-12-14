package com.petherson.avc

import android.os.SystemClock
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.semantics.SemanticsActions
import androidx.test.core.app.ActivityScenario
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File

internal class EditorAssertions(private val compose:ComposeTestRule,private val scenario:ActivityScenario<MainActivity>){
    private val instrumentation=InstrumentationRegistry.getInstrumentation()
    private val files=instrumentation.targetContext.filesDir
    fun evidence(name:String){
        instrumentation.uiAutomation.takeScreenshot()?.let{bmp->
            try{File(files,"editor-$name.png").outputStream().use{bmp.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}}finally{bmp.recycle()}
        }
        File(files,"editor-$name-semantics.txt").writeText(compose.onRoot(useUnmergedTree=true).printToString())
        scenario.onActivity{activity->
            val root=activity.window.decorView
            val insets=ViewCompat.getRootWindowInsets(root)
            File(files,"editor-$name-insets.txt").writeText("ime_visible=${insets?.isVisible(WindowInsetsCompat.Type.ime())}\nime_bottom=${insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom}\nroot_height=${root.height}\n")
        }
    }
    fun checked(name:String,action:()->Unit){
        try{action();File(files,"editor-checks.txt").appendText("$name=PASS\n")}
        catch(e:Throwable){runCatching{evidence(name+"-failure")};File(files,"editor-checks.txt").appendText("$name=FAIL\n");throw AssertionError(name,e)}
    }
    fun assertReviewed(edited:String){
        compose.onNodeWithText("Roteiro do episódio").assertDoesNotExist()
        compose.onNodeWithText(edited).assertExists()
        compose.onNodeWithText("Gerar storyboard").assertIsEnabled()
    }
    fun editAndReview(edited:String){
        checked("enter_edit"){
            compose.onNodeWithText("Editar roteiro").performScrollTo().assertIsEnabled().performClick()
            val editor=compose.onNodeWithText("Roteiro do episódio")
            editor.performScrollTo().performTextReplacement(edited)
            editor.assertTextContains(edited)
            compose.onNodeWithText("Gerar storyboard").assertIsNotEnabled()
        }
        val review=compose.onNodeWithText("Revisar")
        checked("physical_review"){
            try{
                review.assertIsEnabled()
                if(!review.isDisplayed())review.performScrollTo()
                evidence("before-review")
                review.assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(timeoutMillis=5000){compose.onAllNodesWithText("Roteiro do episódio").fetchSemanticsNodes().isEmpty()}
                assertReviewed(edited)
            }catch(e:Throwable){
                runCatching{evidence("touch-failed")}
                val result=runCatching{
                    review.performSemanticsAction(SemanticsActions.OnClick)
                    compose.waitUntil(timeoutMillis=5000){compose.onAllNodesWithText("Roteiro do episódio").fetchSemanticsNodes().isEmpty()}
                    assertReviewed(edited)
                }
                runCatching{evidence("semantic-diagnostic")}
                File(files,"editor-checks.txt").appendText("semantic_diagnostic="+if(result.isSuccess)"PASS\n" else "FAIL\n")
                throw AssertionError("Physical review failed; diagnostic semantics callback="+result.isSuccess,e)
            }
        }
        evidence("reviewed")
    }
}
