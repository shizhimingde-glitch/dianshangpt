declare module 'guacamole-common-js' {
  export class Client {
    constructor(tunnel: Tunnel);
    connect(data?: string): void;
    disconnect(): void;
    getDisplay(): Display;
    sendKeyEvent(pressed: boolean, keysym: number): void;
    sendMouseState(mouseState: Mouse.State): void;
    onerror: ((status: Status) => void) | null;
    onstatechange: ((state: number) => void) | null;
    onclipboard: ((stream: InputStream, mimetype: string) => void) | null;
    static State: {
      IDLE: 0;
      CONNECTING: 1;
      WAITING: 2;
      CONNECTED: 3;
      DISCONNECTING: 4;
      DISCONNECTED: 5;
    };
  }

  export class Display {
    getElement(): HTMLElement;
    scale(scale: number): void;
    getWidth(): number;
    getHeight(): number;
    onresize: ((width: number, height: number) => void) | null;
  }

  export class WebSocketTunnel {
    constructor(tunnelURL: string);
    onerror: ((status: Status) => void) | null;
    onstatechange: ((state: number) => void) | null;
  }

  export class Tunnel {
    onerror: ((status: Status) => void) | null;
    onstatechange: ((state: number) => void) | null;
    static State: {
      CONNECTING: 0;
      OPEN: 1;
      CLOSED: 2;
      UNSTABLE: 3;
    };
  }

  export class Status {
    code: number;
    message: string;
    isError(): boolean;
  }

  export class InputStream {
    onblob: ((data: string) => void) | null;
    onend: (() => void) | null;
  }

  export namespace Mouse {
    class State {
      x: number;
      y: number;
      left: boolean;
      middle: boolean;
      right: boolean;
      up: boolean;
      down: boolean;
    }
  }

  export class Mouse {
    constructor(element: HTMLElement);
    onmousedown: ((mouseState: Mouse.State) => void) | null;
    onmouseup: ((mouseState: Mouse.State) => void) | null;
    onmousemove: ((mouseState: Mouse.State) => void) | null;
  }

  export class Keyboard {
    constructor(element: HTMLElement | Document);
    onkeydown: ((keysym: number) => boolean | void) | null;
    onkeyup: ((keysym: number) => void) | null;
  }
}
