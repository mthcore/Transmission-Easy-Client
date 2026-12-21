import { describe, it, expect } from 'vitest';
import rpcPaths, { DEFAULT_RPC_PATH } from '../rpcPaths';

describe('rpcPaths', () => {
  it.each([
    ['', [DEFAULT_RPC_PATH]],
    ['/', [DEFAULT_RPC_PATH]],
    ['//', [DEFAULT_RPC_PATH]],
    ['/index.html', [DEFAULT_RPC_PATH]],
    ['/transmission/web/', ['/transmission/rpc']],
    ['/transmission/web', ['/transmission/rpc']],
    ['/transmission/web/index.html', ['/transmission/rpc']],
    ['/transmission/web/?a=1#b', ['/transmission/rpc']],
    ['/transmission/rpc/', ['/transmission/rpc']],
    ['/transmission/rpc', ['/transmission/rpc']],
    ['/web/', ['/rpc']],
    ['/proxy/tr/', ['/proxy/tr/rpc', '/proxy/tr']],
  ])('%j leads to %j', (path, expected) => {
    expect(rpcPaths(path)).toEqual(expected);
  });
});
