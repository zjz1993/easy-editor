import {describe, expect, it, vi} from 'vitest';
import {makeCustomRequest} from './makeCustomRequest';

function request() {
  return {
    action: '/upload',
    method: 'POST' as const,
    file: Object.assign(new File(['content'], 'sample.pdf'), {uid: 'request-1'}),
    onSuccess: vi.fn(),
    onError: vi.fn(),
    onProgress: vi.fn(),
  };
}

describe('工具栏上传请求', () => {
  it.each([false, true])('同步或异步返回的地址与原文件一同传给成功回调 %#', async asyncResult => {
    const options = request();
    const url = '/files/sample.pdf';
    makeCustomRequest(() => asyncResult ? Promise.resolve(url) : url)(options);
    await Promise.resolve();
    expect(options.onSuccess).toHaveBeenCalledExactlyOnceWith({data: url}, options.file);
    expect(options.onError).not.toHaveBeenCalled();
  });

  it.each([false, true])('抛出异常或 Promise 拒绝时只通知一次失败 %#', async asyncResult => {
    const options = request();
    const error = new Error('offline');
    makeCustomRequest(() => {
      if (asyncResult) return Promise.reject(error);
      throw error;
    })(options);
    await Promise.resolve();
    expect(options.onError).toHaveBeenCalledExactlyOnceWith(error);
    expect(options.onSuccess).not.toHaveBeenCalled();
  });

  it('使用回调时等待上传器主动完成，保留原始进度', async () => {
    const options = request();
    let finish: () => void;
    makeCustomRequest(({onSuccess, onProgress}) => {
      onProgress?.({percent: 38});
      finish = () => onSuccess?.({data: '/files/ok'});
    })(options);
    await Promise.resolve();
    expect(options.onProgress).toHaveBeenCalledWith({percent: 38});
    expect(options.onSuccess).not.toHaveBeenCalled();
    finish!();
    expect(options.onSuccess).toHaveBeenCalledExactlyOnceWith({data: '/files/ok'});
  });
});
