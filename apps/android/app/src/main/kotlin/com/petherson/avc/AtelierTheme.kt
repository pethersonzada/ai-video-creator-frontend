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
    val gap=16.dp
    val section=20.dp
    val maxWidth=720.dp
    val panelElevation=0.dp
    val row=64.dp
    const val routeTransitionMillis=140
}
private val Night=darkColorScheme(
    primary=Color(0xFFB7C7FF),onPrimary=Color(0xFF172D78),
    primaryContainer=Color(0xFF263D91),onPrimaryContainer=Color(0xFFE1E8FF),
    secondary=Color(0xFFC4CCDE),onSecondary=Color(0xFF293547),
    secondaryContainer=Color(0xFF303B50),onSecondaryContainer=Color(0xFFE2E8F5),
    tertiary=Color(0xFFF0C489),onTertiary=Color(0xFF422B0B),
    tertiaryContainer=Color(0xFF57401F),onTertiaryContainer=Color(0xFFFFE1B4),
    background=Color(0xFF151D2B),onBackground=Color(0xFFF0F3FA),
    surface=Color(0xFF151D2B),onSurface=Color(0xFFF0F3FA),
    surfaceVariant=Color(0xFF263247),onSurfaceVariant=Color(0xFFBAC5D8),
    surfaceContainer=Color(0xFF202B3E),surfaceContainerLow=Color(0xFF192335),
    surfaceContainerHigh=Color(0xFF2B374C),outline=Color(0xFF8190AB),outlineVariant=Color(0xFF43516A),
    error=Color(0xFFFFB4AB),onError=Color(0xFF690005),errorContainer=Color(0xFF762A2B),onErrorContainer=Color(0xFFFFDAD6))
private val Day=lightColorScheme(
    primary=Color(0xFF2548C4),onPrimary=Color.White,
    primaryContainer=Color(0xFFDCE5FF),onPrimaryContainer=Color(0xFF162C7C),
    secondary=Color(0xFF48566D),onSecondary=Color.White,
    secondaryContainer=Color(0xFFE0E7F1),onSecondaryContainer=Color(0xFF223047),
    tertiary=Color(0xFF805015),onTertiary=Color.White,
    tertiaryContainer=Color(0xFFFFE1B4),onTertiaryContainer=Color(0xFF392300),
    background=Color(0xFFF5F7FC),onBackground=Color(0xFF182339),
    surface=Color(0xFFF5F7FC),onSurface=Color(0xFF182339),
    surfaceVariant=Color(0xFFE0E6F0),onSurfaceVariant=Color(0xFF48566D),
    surfaceContainer=Color(0xFFE9EEF7),surfaceContainerLow=Color(0xFFEDF1F8),
    surfaceContainerHigh=Color(0xFFDFE6F1),outline=Color(0xFF68768D),outlineVariant=Color(0xFFC6D0E1),
    error=Color(0xFFB3261E),onError=Color.White,errorContainer=Color(0xFFFFDAD6),onErrorContainer=Color(0xFF410002))
private fun type(size:Int,line:Int,weight:FontWeight=FontWeight.Normal,tracking:Float=0f)=TextStyle(
    fontFamily=FontFamily.SansSerif,fontSize=size.sp,lineHeight=line.sp,fontWeight=weight,letterSpacing=tracking.sp)
private val StudioType=Typography(
    displayLarge=type(40,44,FontWeight.Bold,-1.5f),displayMedium=type(34,39,FontWeight.Bold,-1f),
    displaySmall=type(30,36,FontWeight.Bold,-.7f),headlineLarge=type(28,34,FontWeight.Bold,-.6f),
    headlineMedium=type(24,30,FontWeight.SemiBold,-.4f),headlineSmall=type(22,28,FontWeight.SemiBold,-.3f),
    titleLarge=type(20,26,FontWeight.SemiBold),titleMedium=type(16,22,FontWeight.SemiBold),titleSmall=type(14,20,FontWeight.SemiBold),
    bodyLarge=type(16,24),bodyMedium=type(14,21),bodySmall=type(12,18),
    labelLarge=type(14,20,FontWeight.SemiBold),labelMedium=type(12,16,FontWeight.Medium),labelSmall=type(11,16,FontWeight.Medium))
@Composable internal fun AtelierTheme(dark:Boolean=isSystemInDarkTheme(),content:@Composable ()->Unit) {
    MaterialTheme(colorScheme=if(dark)Night else Day,typography=StudioType,
        shapes=Shapes(extraSmall=RoundedCornerShape(6.dp),small=RoundedCornerShape(8.dp),
            medium=RoundedCornerShape(12.dp),large=RoundedCornerShape(18.dp),extraLarge=RoundedCornerShape(24.dp)),content=content)
}
