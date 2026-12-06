import type { RumpusBridge } from '../../shared/bridge';

declare global {
  interface Window {
    rumpus: RumpusBridge;
  }
}
