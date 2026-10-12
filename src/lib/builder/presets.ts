type Preset={category:string;type:string;label:string;width:number;height:number};
export const dimensionPresets:Preset[]=[
 ["paineis","painel_redondo_pequeno","Painel redondo pequeno",80,80],["paineis","painel_redondo_medio","Painel redondo médio",100,100],["paineis","painel_redondo_grande","Painel redondo grande",120,120],["paineis","painel_vertical","Painel vertical",100,180],["paineis","painel_retangular","Painel retangular",150,100],
 ["baloes","arranjo_pequeno","Arranjo pequeno",60,90],["baloes","arranjo_medio","Arranjo médio",80,140],["baloes","arranjo_grande","Arranjo grande",120,180],["baloes","arco_pequeno","Arco pequeno",100,120],["baloes","arco_medio","Arco médio",150,180],["baloes","arco_grande","Arco grande",200,220],
 ["mesas","mesa_principal","Mesa principal",120,60],["mesas","mesa_retangular_pequena","Mesa retangular pequena",90,50],["mesas","mesa_redonda","Mesa redonda",70,70],
 ["suportes","pedestal_pequeno","Pedestal pequeno",30,40],["suportes","pedestal_medio","Pedestal médio",35,55],["suportes","pedestal_grande","Pedestal grande",40,70],
 ["bandejas","bandeja_pequena","Bandeja pequena",20,15],["bandejas","bandeja_media","Bandeja média",30,20],["bandejas","bandeja_grande","Bandeja grande",40,30],
 ["displays","display_pequeno","Display pequeno",30,50],["displays","display_medio","Display médio",40,70],["displays","display_grande","Display grande",60,100],
 ["personagens","display_pequeno","Personagem pequeno",30,50],["personagens","display_medio","Personagem médio",40,70],["personagens","display_grande","Personagem grande",60,100],
 ["numeros","numero_led_pequeno","Número LED pequeno",30,45],["numeros","numero_led_medio","Número LED médio",40,60],["numeros","numero_led_grande","Número LED grande",55,80],
 ["plantas","planta_pequena","Planta pequena",25,40],["plantas","planta_media","Planta média",35,60],["plantas","planta_grande","Planta grande",50,90],
].map(([category,type,label,width,height])=>({category:String(category),type:String(type),label:String(label),width:Number(width),height:Number(height)}));
export function dimensionPreset(category:string,type:string){return dimensionPresets.find(p=>p.category===category&&p.type===type);}
export function changeComponentType<T extends {category:string;component_type:string;dimension_source:string;width_cm:number;height_cm:number}>(value:T,category:string,type:string):T{
 const preset=dimensionPreset(category,type);return {...value,category,component_type:type,...(preset&&value.dimension_source==="preset"?{width_cm:preset.width,height_cm:preset.height}:{})};
}
