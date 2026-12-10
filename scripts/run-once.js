import { runDaily } from '../src/scheduler.js';

const publish = process.argv.includes('--publish');
const result = await runDaily({ publish });
console.log(JSON.stringify(result, null, 2));

if (result.errors?.length) {
  console.warn('\n⚠️ 部分数据源失败（不影响其他板块）：');
  for (const e of result.errors) console.warn(` - ${e.section}: ${e.message}`);
}
