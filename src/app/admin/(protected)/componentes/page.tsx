import {getBuilderAdminData} from "@/lib/builder/admin";
import {BuilderLibrary} from "@/components/admin/BuilderLibrary";
import styles from "../../admin.module.css";
export const dynamic="force-dynamic";
export default async function ComponentsAdmin(){const data=await getBuilderAdminData();return <><p className={styles.eyebrow}>Catálogo</p><h1 className={styles.title}>Componentes</h1><p className={styles.description}>Itens visuais do montador e suas unidades físicas equivalentes.</p>{data?<BuilderLibrary data={data}/>:<p role="alert">Não foi possível carregar os componentes.</p>}</>;}
