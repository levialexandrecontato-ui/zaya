import {notFound} from "next/navigation";
import Link from "next/link";
import {getCatalog} from "@/lib/catalog/data";
import {getBuilderOptions,getProductDemo} from "@/lib/builder/data";
import {catalogImage} from "@/lib/catalog/images";
import {defaultScene} from "@/lib/builder/demo";
import {VisualBuilder} from "@/components/builder/VisualBuilder";
export const dynamic="force-dynamic";
export default async function MountDecoration({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{suggested?:string}>}){const {slug}=await params,catalog=await getCatalog(),product=catalog.products.find(p=>p.slug===slug);if(!product)notFound();const [options,configuration]=await Promise.all([getBuilderOptions(product.id),getProductDemo(product.id)]);if(!options.length||!configuration)return <main id="conteudo" className="container rental-page"><h1>Esta decoração já tem uma composição especial.</h1><p>Você pode conferir as fotos e usar o kit completo na página da decoração.</p><Link href={`/decoracoes/${slug}`} className="button-primary">Voltar à decoração</Link></main>;return <VisualBuilder key={product.id} product={{id:product.id,slug,name:product.name,price_cents:Math.round(product.price*100)}} options={options} configuration={configuration} scene={configuration.scene_path?catalogImage(configuration.scene_path):configuration.width_cm===600&&configuration.height_cm===400?"/images/builder-scene-v1.svg":defaultScene} suggestedMode={(await searchParams).suggested==="1"}/>;}
