package com.petherson.avc

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp

/** Real scene data, not a simulated rendered frame. */
@Composable internal fun DemoSceneHeader(index:Int,label:String,shots:Int,expanded:Boolean,onClick:()->Unit){
    Surface(color=MaterialTheme.colorScheme.surfaceContainerHigh,shape=MaterialTheme.shapes.medium,
        modifier=Modifier.fillMaxWidth().semantics{stateDescription=if(expanded)"Expandida" else "Recolhida"}.clickable(role=Role.Button,onClick=onClick)){
        Row(Modifier.padding(12.dp).heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
            Surface(color=MaterialTheme.colorScheme.primaryContainer,shape=MaterialTheme.shapes.small){
                Text((index+1).toString().padStart(2,'0'),Modifier.padding(10.dp),style=MaterialTheme.typography.titleLarge,color=MaterialTheme.colorScheme.onPrimaryContainer)
            }
            Column(Modifier.weight(1f)){
                Text("Cena ${index+1}",style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                Text(label.ifBlank{"Storyboard"},style=MaterialTheme.typography.titleMedium)
                Text("$shots "+if(shots==1)"plano" else "planos",style=MaterialTheme.typography.bodySmall)
            }
            Icon(if(expanded)Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,null)
        }
    }
}
@Composable internal fun DemoShotCard(index:Int,line:String,camera:String){
    Surface(color=MaterialTheme.colorScheme.surfaceContainer,shape=MaterialTheme.shapes.small,border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant),modifier=Modifier.fillMaxWidth()){
        Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)){
            Text((index+1).toString().padStart(2,'0'),style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.primary)
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text("PLANO ${index+1}",style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                Text(line,style=MaterialTheme.typography.bodyLarge)
            }
        }
    }
}
