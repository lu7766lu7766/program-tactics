/**
 * FakeEngine 是照契約範例關卡（contracts/examples/js-s1-u04.json）寫的：
 * 它不執行 onTurn，只假設固定流程。測試 FakeEngine 時要用這一份，不能用正式關卡。
 */
import example from '@pt/contracts/examples/js-s1-u04.json';
import type { PublicLevel } from '@pt/contracts';

export const fakeEngineLevel: PublicLevel = example as unknown as PublicLevel;
