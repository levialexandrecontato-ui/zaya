export type InventoryKind="rental"|"consumable"|"visual";
export interface ComponentStock {component_id:string;controlled:boolean;quantity:number;total:number|null;available:number|null;revision:number}
export function parseStockQuantity(value:unknown,min=0,max=1000):number|null {if(typeof value!=="string"&&typeof value!=="number")return null;const text=String(value);if(!/^[0-9]+$/.test(text))return null;const n=Number(text);return Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;}
export function tracksStock(component:{track_stock?:boolean|null;inventory_kind:string}){return component.track_stock??component.inventory_kind==="rental";}
export interface CompositionIssue {code:string;component_id?:string}
export interface StockSaveResult {status:"VALID"|"INCOMPLETE";issues:CompositionIssue[];configuration:import("./demo").DemoConfiguration|null;previous_revision:number|null}
export const stockModes=[{id:"rental",label:"Locável"},{id:"consumable",label:"Consumível"},{id:"visual",label:"Visual"}] as const;
export const stockMessages:Record<string,string>={
 DUPLICATE_INVENTORY_RESOURCE:"Este recurso de estoque já está sendo usado por outro item obrigatório desta decoração.",
 MISSING_INVENTORY_RESOURCE:"Vincule uma unidade de estoque antes de disponibilizar este item.",
 INVALID_INVENTORY_RESOURCE:"Escolha uma peça física ativa. Recursos agregados ou retirados não podem controlar disponibilidade.",
 INCLUDED_NOT_SELECTED:"Um item incluído deve aparecer na composição inicial. O cliente pode removê-lo se você permitir.",
 INCLUDED_ADDITIONAL_PRICE:"O preço de um item incluído já faz parte do kit. Remova seu preço adicional.",
 NON_STOCK_RESOURCE:"Um elemento visual ou consumível não deve usar unidades de locação.",
 VISUAL_PRICE_NOT_ZERO:"Um elemento puramente visual não pode ter preço adicional.",
 INVALID_STOCK_QUANTITY:"Informe uma quantidade inteira entre 0 e 1000.",
 INVALID_COMPONENT_QUANTITY:"Informe uma quantidade utilizada inteira entre 1 e 100.",
 INSUFFICIENT_COMPONENT_STOCK:"O estoque não atende à quantidade utilizada. Ajuste a composição ou salve como rascunho.",
 STOCK_REVISION_CONFLICT:"Outro administrador atualizou o estoque. Reabra o componente para carregar a quantidade atual.",
 STOCK_COMMITTED:"Existem unidades comprometidas com reservas, holds ou bloqueios. Não é possível alterar esse controle agora.",
 STOCK_CONTROL_REQUIRED:"Ative Controlar estoque antes de alterar a quantidade.",
 STOCK_MANAGED_IN_COMPONENTS:"O estoque é gerenciado em Componentes. Reabra o cadastro para atualizar a quantidade.",
 RETIRED_UNIT_IMMUTABLE:"Uma unidade aposentada não pode ser reativada ou reutilizada.",
};
export function stockError(message?:string){const blocked=message?.match(/STOCK_REDUCTION_BLOCKED:(\d+)/);if(blocked)return `Não é possível reduzir o estoque para a quantidade solicitada porque ${blocked[1]} unidades estão comprometidas com reservas, bloqueios ou outros vínculos.`;return Object.entries(stockMessages).find(([code])=>message?.includes(code))?.[1]||"Não foi possível salvar a composição. Confira os vínculos e tente novamente.";}
