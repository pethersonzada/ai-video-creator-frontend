package com.petherson.avc

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

internal object LayoutTokens {
    val gap = 12.dp
    val section = 24.dp
    val maxWidth = 640.dp
    val panelElevation = 0.dp
    const val routeTransitionMillis = 180
}

private val Night = darkColorScheme(
    primary = Color(0xFFF5BE76), onPrimary = Color(0xFF432804),
    primaryContainer = Color(0xFF5F3D12), onPrimaryContainer = Color(0xFFFFDDB1),
    background = Color(0xFF151917), onBackground = Color(0xFFF0EDE6),
    surface = Color(0xFF151917), onSurface = Color(0xFFF0EDE6),
    surfaceVariant = Color(0xFF2B322E), onSurfaceVariant = Color(0xFFCBD1C9),
    secondaryContainer = Color(0xFF334A43), onSecondaryContainer = Color(0xFFD1EFE4),
    surfaceContainer = Color(0xFF232A26), outline = Color(0xFF89978D)
)

private val Day = lightColorScheme(
    primary = Color(0xFF77470B), onPrimary = Color.White,
    primaryContainer = Color(0xFFFFDDB1), onPrimaryContainer = Color(0xFF2D1700),
    background = Color(0xFFFCF9F2), onBackground = Color(0xFF1B211D),
    surface = Color(0xFFFCF9F2), onSurface = Color(0xFF1B211D),
    surfaceVariant = Color(0xFFE3EAE1), onSurfaceVariant = Color(0xFF3E4941),
    secondaryContainer = Color(0xFFCFEADF), onSecondaryContainer = Color(0xFF182F28),
    surfaceContainer = Color(0xFFECEFE7), outline = Color(0xFF68766C)
)

@Composable
internal fun AtelierTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) Night else Day,
        typography = Typography(
            headlineLarge = TextStyle(
                fontFamily = FontFamily.Serif, fontWeight = FontWeight.Medium,
                fontSize = 36.sp, lineHeight = 43.sp
            ),
            titleLarge = TextStyle(fontWeight = FontWeight.Medium, fontSize = 22.sp, lineHeight = 28.sp)
        ),
        shapes = Shapes(small = RoundedCornerShape(10.dp), medium = RoundedCornerShape(16.dp)),
        content = content
    )
}
