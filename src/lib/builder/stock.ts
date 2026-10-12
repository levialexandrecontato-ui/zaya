export type InventoryKind="rental"|"consumable"|"visual";
export interface CompositionIssue {code:string;component_id?:string}
export interface StockSaveResult {status:"VALID"|"INCOMPLETE";issues:CompositionIssue[];configuration:import("./demo").DemoConfiguration|null;previous_revision:number|null}
export const stockModes=[{id:"rental",label:"Peça de locação · usa estoque"},{id:"consumable",label:"Consumível · sem bloqueio de agenda"},{id:"visual",label:"Visual · sem estoque ou cobrança"}] as const;
export const stockMessages:Record<string,string>={
 DUPLICATE_INVENTORY_RESOURCE:"Este recurso de estoque já está sendo usado por outro item obrigatório desta decoração.",
 MISSING_INVENTORY_RESOURCE:"Vincule uma unidade de estoque antes de disponibilizar este item.",
 INVALID_INVENTORY_RESOURCE:"Escolha uma peça física ativa. Recursos agregados ou retirados não podem controlar disponibilidade.",
 INCLUDED_NOT_SELECTED:"Um item incluído deve aparecer na composição inicial. O cliente pode removê-lo se você permitir.",
 INCLUDED_ADDITIONAL_PRICE:"O preço de um item incluído já faz parte do kit. Remova seu preço adicional.",
 NON_STOCK_RESOURCE:"Um elemento visual ou consumível não deve usar unidades de locação.",
 VISUAL_PRICE_NOT_ZERO:"Um elemento puramente visual não pode ter preço adicional.",
};
export function stockError(message?:string){return Object.entries(stockMessages).find(([code])=>message?.includes(code))?.[1]||"Não foi possível salvar a composição. Confira os vínculos e tente novamente.";}
