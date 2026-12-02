import {database} from '@/lib/finance-store';
import {unifiedProfitabilityAdjustments} from './profitability-adjustments';

export async function getUnifiedProfitabilityAdjustments(){
 const rows=await database().prepare("SELECT data,version,updated_at FROM operation_changes WHERE entity='profitabilityAdjustment' AND deleted=0 ORDER BY updated_at,id").all<{data:string;version:number;updated_at:string}>();
 return unifiedProfitabilityAdjustments(rows.results);
}
