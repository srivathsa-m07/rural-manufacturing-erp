import { artisanTools } from './artisan.tools.js';
import { bomTools } from './bom.tools.js';
import { financeTools } from './finance.tools.js';
import { inventoryTools } from './inventory.tools.js';
import { ordersTools } from './orders.tools.js';
import { procurementTools } from './procurement.tools.js';
import { productionTools } from './production.tools.js';
import { qualityTools } from './quality.tools.js';
import { ToolRegistry } from './tool-registry.js';

export function createErpToolRegistry(): ToolRegistry {
  const registry = new ToolRegistry();
  registry.registerMany(ordersTools);
  registry.registerMany(inventoryTools);
  registry.registerMany(bomTools);
  registry.registerMany(procurementTools);
  registry.registerMany(productionTools);
  registry.registerMany(qualityTools);
  registry.registerMany(artisanTools);
  registry.registerMany(financeTools);
  return registry;
}

export { ToolRegistry } from './tool-registry.js';
export type {
  ErpToolDefinition,
  ErpToolExecutionOutput,
  ErpToolExecutionResult,
} from './tool-registry.js';
