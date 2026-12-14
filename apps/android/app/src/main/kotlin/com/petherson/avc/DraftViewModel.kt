package com.petherson.avc

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel

internal class DraftViewModel(private val state: SavedStateHandle) : ViewModel() {
    val prompt = state.getStateFlow("prompt", "")
    val duration = state.getStateFlow("duration", 60)
    val parts = state.getStateFlow("parts", 1)
    val style = state.getStateFlow("style", "Documentário")

    fun changePrompt(value: String) { state["prompt"] = value }
    fun changeDuration(value: Int) { state["duration"] = value }
    fun changeParts(value: Int) { state["parts"] = value.coerceIn(1, 5) }
    fun changeStyle(value: String) { state["style"] = value }
}
