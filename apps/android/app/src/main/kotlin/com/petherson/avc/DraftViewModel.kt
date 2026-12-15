package com.petherson.avc

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.petherson.avc.contracts.ProductionRepository
import com.petherson.avc.contracts.IdeaPrompt
import com.petherson.avc.contracts.ProductionRequest
import com.petherson.avc.contracts.SubmissionKeys
import com.petherson.avc.platform.PendingJournalFull
import com.petherson.avc.platform.PendingJournalUnreadable
import com.petherson.avc.platform.RecoveryUnavailable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal class DraftViewModel(private val state: SavedStateHandle) : ViewModel() {
    val prompt = state.getStateFlow("prompt", "")
    val duration = state.getStateFlow("duration", 30)
    val parts = state.getStateFlow("parts", 1)
    val style = state.getStateFlow("style", "Documentário")
    val target = state.getStateFlow("target", "auto")
    private val submittedJob = MutableStateFlow<String?>(null)
    val newJob = submittedJob.asStateFlow()
    fun consumeJob() { submittedJob.value = null }
    fun changeTarget(value: String) { state["target"] = value }

    fun changePrompt(value: String) { state["prompt"] = value }
    fun changeDuration(value: Int) { state["duration"] = value }
    fun changeParts(value: Int) { state["parts"] = value.coerceIn(1, 8) }
    fun changeStyle(value: String) { state["style"] = value }

    private var submission: kotlinx.coroutines.Job? = null

    fun stopSubmission() {
        submission?.cancel()
        feedback.value = null
        submittedJob.value = null
    }

    private val sending = MutableStateFlow(false)
    val busy = sending.asStateFlow()
    private val feedback = MutableStateFlow<String?>(null)
    val message = feedback.asStateFlow()

    fun submit(api: ProductionRepository) {
        val theme = prompt.value
        if (!IdeaPrompt.valid(theme) || !sending.compareAndSet(false, true)) return
        val (category, genre) = when (style.value) {
            "Suspense" -> "suspense" to "suspense"
            "Aventura" -> "fantasy" to "adventure"
            else -> "education" to "drama"
        }
        val request = ProductionRequest(
            operation = "outline", theme = theme, category = category, genre = genre,
            parts = parts.value, duration = duration.value, target = target.value
        )
        // Match the exact outline options; retain a random key across lost responses and process recreation.
        val fingerprint = java.security.MessageDigest.getInstance("SHA-256")
            .digest(listOf(theme, category, genre, request.parts.toString(), request.duration.toString(), request.target,
                request.narrator, request.world).joinToString("\u0000").toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val key = if (state.get<String>("outlineFingerprint") == fingerprint)
            state.get<String>("outlineKey") ?: SubmissionKeys.newOutline()
        else SubmissionKeys.newOutline()
        state["outlineFingerprint"] = fingerprint
        state["outlineKey"] = key
        feedback.value = null
        submission = viewModelScope.launch {
            try {
                val capabilities = api.capabilities()
                feedback.value = when {
                    capabilities.budgetUsd != 0 || request.target !in capabilities.targets ->
                        "Geração gratuita indisponível."
                    request.parts > capabilities.maxParts ->
                        "Escolha até ${capabilities.maxParts} partes."
                    else -> {
                        val job = api.submit(request, key)
                        state.remove<String>("outlineKey")
                        state.remove<String>("outlineFingerprint")
                        submittedJob.value = job.id
                        "Roteiro enviado. Acompanhe a produção."
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                feedback.value = when(e){
                    is PendingJournalFull -> "Limite de operações pendentes. Consulte ou arquive uma operação."
                    is PendingJournalUnreadable -> "Registro local ilegível. Reconcilie antes de gerar novamente."
                    is RecoveryUnavailable -> "Consulta segura indisponível. Nenhum reenvio realizado."
                    else -> "Envio sem confirmação. Consulte as operações salvas ou o Estúdio antes de reenviar."
                }
            } finally {
                sending.value = false
            }
        }
    }
}
