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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.semantics.contentDescription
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
@Composable internal fun DemoShotCard(index:Int,line:String,camera:String,subject:String,suggested:Boolean){
    val format=when(camera){"wide"->"Plano geral";"medium"->"Plano médio";"close"->"Primeiro plano";"detail"->"Detalhe";else->"Sem enquadramento definido"}
    Surface(color=MaterialTheme.colorScheme.surfaceContainer,shape=MaterialTheme.shapes.medium,border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant),modifier=Modifier.fillMaxWidth()){
        Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(14.dp),verticalAlignment=Alignment.CenterVertically){
            FramingDiagram(camera,Modifier.width(84.dp).aspectRatio(9f/16f))
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(6.dp)){
                Text("PLANO "+(index+1).toString().padStart(2,'0'),style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.primary)
                Text(format,style=MaterialTheme.typography.titleMedium)
                Text(line,style=MaterialTheme.typography.bodyMedium)
                if(subject.isNotBlank())Text("Foco: "+subject,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                Text(if(suggested)"Composição sugerida" else "Esquema de câmera",style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
@Composable private fun FramingDiagram(camera:String,modifier:Modifier){
    val accent=MaterialTheme.colorScheme.primary
    val grid=androidx.compose.ui.graphics.Color(0xFF586575)
    val bg=androidx.compose.ui.graphics.Color(0xFF18222D)
    val subject=androidx.compose.ui.graphics.Color(0xFFB2BBC7)
    androidx.compose.foundation.Canvas(modifier.clip(MaterialTheme.shapes.small).semantics{contentDescription="Esquema de composição vertical 9 por 16"}){
        val w=size.width;val h=size.height
        drawRect(bg)
        for(p in listOf(1f/3,2f/3)){
            drawLine(grid,Offset(w*p,0f),Offset(w*p,h),1.dp.toPx())
            drawLine(grid,Offset(0f,h*p),Offset(w,h*p),1.dp.toPx())
        }
        if(camera.isNotBlank()){
            val scale=when(camera){"wide"->.55f;"medium"->1.0f;"close","detail"->1.8f;else->.75f}
            val r=w*.14f*scale;val center=Offset(w*.5f,h*.39f)
            drawCircle(subject,r,center)
            drawRoundRect(subject,topLeft=Offset(center.x-r*1.4f,center.y+r*1.15f),size=Size(r*2.8f,r*3.4f),cornerRadius=CornerRadius(r*.5f))
        }
        drawLine(accent,Offset(w*.5f-6.dp.toPx(),h*.5f),Offset(w*.5f+6.dp.toPx(),h*.5f),1.dp.toPx())
        drawLine(accent,Offset(w*.5f,h*.5f-6.dp.toPx()),Offset(w*.5f,h*.5f+6.dp.toPx()),1.dp.toPx())
    }
}
@Composable internal fun DemoFilmHero(poster:androidx.compose.ui.graphics.ImageBitmap?,onOpen:()->Unit){
    Surface(color=androidx.compose.ui.graphics.Color(0xFF18222D),shape=MaterialTheme.shapes.large,modifier=Modifier.fillMaxWidth()){
        Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(14.dp),verticalAlignment=Alignment.CenterVertically){
            if(poster!=null)androidx.compose.foundation.Image(poster,"Frame real de Sinal no farol",Modifier.width(82.dp).aspectRatio(9f/16f).clip(MaterialTheme.shapes.small),contentScale=androidx.compose.ui.layout.ContentScale.Crop)
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(5.dp)){
                Text("NA MESA",style=MaterialTheme.typography.labelSmall,color=androidx.compose.ui.graphics.Color(0xFFF1C486))
                Text("Sinal no farol",style=MaterialTheme.typography.headlineSmall,color=androidx.compose.ui.graphics.Color.White)
                Text("Filme de exemplo · 35 s · 720p",style=MaterialTheme.typography.bodySmall,color=androidx.compose.ui.graphics.Color(0xFFD1DAE5))
                androidx.compose.material3.Button(onClick=onOpen,colors=ButtonDefaults.buttonColors(containerColor=androidx.compose.ui.graphics.Color(0xFFF1C486),contentColor=androidx.compose.ui.graphics.Color(0xFF272014)),modifier=Modifier.fillMaxWidth()){Text("Assistir exemplo")}
            }
        }
    }
}
