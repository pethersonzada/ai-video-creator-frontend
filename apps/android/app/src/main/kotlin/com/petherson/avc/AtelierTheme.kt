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
    val gap=12.dp
    val section=18.dp
    val maxWidth=720.dp
    val panelElevation=0.dp
    val row=64.dp
    const val routeTransitionMillis=140
}
private val Night=darkColorScheme(
    primary=Color(0xFFF1C486),onPrimary=Color(0xFF272014),
    primaryContainer=Color(0xFFEDCD9F),onPrimaryContainer=Color(0xFF272014),
    secondary=Color(0xFFC4CCDE),onSecondary=Color(0xFF293547),
    secondaryContainer=Color(0xFF303B50),onSecondaryContainer=Color(0xFFE2E8F5),
    tertiary=Color(0xFFF0C489),onTertiary=Color(0xFF422B0B),
    tertiaryContainer=Color(0xFF57401F),onTertiaryContainer=Color(0xFFFFE1B4),
    background=Color(0xFF191D26),onBackground=Color(0xFFF4F1EC),
    surface=Color(0xFF191D26),onSurface=Color(0xFFF4F1EC),
    surfaceVariant=Color(0xFF303845),onSurfaceVariant=Color(0xFFB9C0CB),
    surfaceContainer=Color(0xFF232934),surfaceContainerLow=Color(0xFF191D26),
    surfaceContainerHigh=Color(0xFF303845),outline=Color(0xFF909AA9),outlineVariant=Color(0xFF414A58),
    error=Color(0xFFFFB4AB),onError=Color(0xFF690005),errorContainer=Color(0xFF762A2B),onErrorContainer=Color(0xFFFFDAD6))
private val Day=lightColorScheme(
    primary=Color(0xFF795020),onPrimary=Color.White,
    primaryContainer=Color(0xFFE8D7BD),onPrimaryContainer=Color(0xFF35261B),
    secondary=Color(0xFF505D6D),onSecondary=Color.White,
    secondaryContainer=Color(0xFFE0E7F1),onSecondaryContainer=Color(0xFF223047),
    tertiary=Color(0xFF805015),onTertiary=Color.White,
    tertiaryContainer=Color(0xFFFFE1B4),onTertiaryContainer=Color(0xFF392300),
    background=Color(0xFFF1F3F6),onBackground=Color(0xFF1C2532),
    surface=Color(0xFFF1F3F6),onSurface=Color(0xFF1C2532),
    surfaceVariant=Color(0xFFE1E6ED),onSurfaceVariant=Color(0xFF505D6D),
    surfaceContainer=Color(0xFFFFFFFF),surfaceContainerLow=Color(0xFFF1F3F6),
    surfaceContainerHigh=Color(0xFFE1E6ED),outline=Color(0xFF68778A),outlineVariant=Color(0xFFC7D0DC),
    error=Color(0xFFB3261E),onError=Color.White,errorContainer=Color(0xFFFFDAD6),onErrorContainer=Color(0xFF410002))
private fun type(size:Int,line:Int,weight:FontWeight=FontWeight.Normal,tracking:Float=0f)=TextStyle(
    fontFamily=FontFamily.SansSerif,fontSize=size.sp,lineHeight=line.sp,fontWeight=weight,letterSpacing=tracking.sp)
private val StudioType=Typography(
    displayLarge=type(40,44,FontWeight.Bold,-1.5f),displayMedium=type(34,39,FontWeight.Bold,-1f),
    displaySmall=type(30,32,FontWeight.ExtraBold,-1f),headlineLarge=type(30,34,FontWeight.ExtraBold,-.8f),
    headlineMedium=type(24,30,FontWeight.SemiBold,-.4f),headlineSmall=type(22,28,FontWeight.SemiBold,-.3f),
    titleLarge=type(20,26,FontWeight.SemiBold),titleMedium=type(16,22,FontWeight.SemiBold),titleSmall=type(14,20,FontWeight.SemiBold),
    bodyLarge=type(16,24),bodyMedium=type(14,21),bodySmall=type(12,18),
    labelLarge=type(14,20,FontWeight.SemiBold),labelMedium=type(12,16,FontWeight.Medium),labelSmall=type(11,16,FontWeight.Medium))
@Composable internal fun AtelierTheme(dark:Boolean=isSystemInDarkTheme(),content:@Composable ()->Unit) {
    MaterialTheme(colorScheme=if(dark)Night else Day,typography=StudioType,
        shapes=Shapes(extraSmall=RoundedCornerShape(6.dp),small=RoundedCornerShape(8.dp),
            medium=RoundedCornerShape(12.dp),large=RoundedCornerShape(18.dp),extraLarge=RoundedCornerShape(24.dp)),content=content)
}

internal object StudioMediaTokens {
    val monitor=Color(0xFF10131A)
    val timeScrim=Color(0xDD10131A)
}
