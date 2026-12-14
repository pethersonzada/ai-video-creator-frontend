package com.petherson.avc
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController

// Work owns this UI shell; no audio, renderer, network or DB initialization on launch.
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { MaterialTheme { NativeBootstrap() } }
    }
}
@Composable private fun NativeBootstrap() {
    val nav = rememberNavController()
    Scaffold(contentWindowInsets = WindowInsets.safeDrawing) { padding ->
        NavHost(navController = nav, startDestination = "bootstrap",
            modifier = Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)) {
            composable("bootstrap") {
                Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("AI Video Creator", style = MaterialTheme.typography.headlineMedium)
                    Text("Base nativa de integração. Interface e motor em desenvolvimento.")
                    Text("Esta compilação não substitui o APK 31.")
                }
            }
        }
    }
}
