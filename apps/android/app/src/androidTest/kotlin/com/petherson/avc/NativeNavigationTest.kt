package com.petherson.avc

import androidx.activity.ComponentActivity
import org.junit.Before
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performImeAction
import org.junit.Rule
import org.junit.Test

class NativeNavigationTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()
    @Before fun render() = compose.setContent { AtelierTheme { NativeUi() } }

    @Test
    fun switchingTabsRestoresAccountRoot() {
        compose.onNodeWithText("Conta").performClick()
        compose.onNodeWithText("Perfil").performClick()
        compose.onNodeWithContentDescription("Voltar para Minha conta").assertIsDisplayed()
        compose.onNodeWithText("Projetos").performClick()
        compose.onNodeWithText("Conta").performClick()
        compose.onNodeWithText("Minha conta").assertIsDisplayed()
    }

    @Test
    fun draftSurvivesTabSwitch() {
        compose.onNodeWithContentDescription("Ideia do vídeo").performTextInput("O eclipse")
        compose.onNodeWithContentDescription("Ideia do vídeo").performImeAction()
        compose.onNodeWithText("Conta").performClick()
        compose.onNodeWithText("Criar").performClick()
        compose.onNodeWithText("O eclipse").assertIsDisplayed()
    }
}
