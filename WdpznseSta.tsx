import WebView, { WebViewProps } from 'react-native-webview';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';

export type AppIdentity = {
  adid: string;
  gps_adid: string;
  appid: string;
};

type WebViewHandle = {
  goForward(): void;
  goBack(): void;
  reload(): void;
  stopLoading(): void;
  postMessage(data: string): void;
  injectJavaScript(data: string): void;
};

const WebViewWithRef = WebView as unknown as React.ForwardRefExoticComponent<
  WebViewProps & React.RefAttributes<WebViewHandle>
>;

const esc = (v: string) => {
  let out = String(v ?? '');
  out = out.split('\\').join('\\\\');
  out = out.split("'").join("\\'");
  return out;
};

const ADID_WAIT_MS = 8000;

function buildTargetUrl(baseUrl: string, identity: AppIdentity): string {
  if (!baseUrl) return baseUrl;
  const params: string[] = [];
  if (identity.gps_adid) params.push(`gps_adid=${encodeURIComponent(identity.gps_adid)}`);
  if (identity.adid) params.push(`adid=${encodeURIComponent(identity.adid)}`);
  if (identity.appid) params.push(`appid=${encodeURIComponent(identity.appid)}`);
  if (!params.length) return baseUrl;
  return baseUrl + (baseUrl.includes('?') ? '&' : '?') + params.join('&');
}

function buildUserAgent(data: any, identity: AppIdentity): string | undefined {
  const shellVer = typeof data.userAgent === 'string' ? data.userAgent.trim() : '';
  if (!shellVer) return undefined;
  const origin = DeviceInfo.getUserAgentSync();

  const brand = Platform.OS === 'android'
    ? String((Platform.constants as { Brand?: string }).Brand ?? '')
    : 'iOS';
  const suffix = `/${brand}/${shellVer}` +
    (identity.adid ? ` UUID/${identity.adid}` : '');
  return `${origin}${suffix}`;
}

export default function WdpznseScreen({
  data,
  identity,
}: {
  data: any;
  identity: AppIdentity;
}) {
  const wvRef = useRef<WebViewHandle>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (wvRef.current) {
        wvRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (identity.adid) {
      setReady(true);
      return;
    }
    const t = setTimeout(() => setReady(true), ADID_WAIT_MS);
    return () => clearTimeout(t);
  }, [identity.adid]);

  const target = useMemo(() => {
    if (!ready) return null;
    return {
      url: buildTargetUrl(data.toUrl, identity),
      userAgent: buildUserAgent(data, identity),
    };

  }, [ready]);

  const injectScript =
    `window.adid='${esc(identity.adid)}';` +
    `window.gps_adid='${esc(identity.gps_adid)}';` +
    `window.appid='${esc(identity.appid)}';` +
    `${data.config ?? ''};true;`;

  useEffect(() => {
    wvRef.current?.injectJavaScript(injectScript);
  }, [injectScript]);

  const openExternal = (url: string) => {
    Linking.openURL(url).catch(err => console.log(err));
  };

  if (!target || !target.url) {
    return null;
  }

  return (
    <WebViewWithRef
      style={{ flex: 1 }}
      ref={wvRef}
      source={{ uri: target.url }}
      userAgent={target.userAgent}
      injectedJavaScriptBeforeContentLoaded={injectScript}
      injectedJavaScript={injectScript}
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={request => {
        const url = request.url;
        if (url.includes('.apk')) {
          openExternal(url);
          return false;
        }
        if (!url.startsWith('http')) {
          openExternal(url);
          return false;
        }
        if (url.includes('myapp=1')) {
          openExternal(url);
          return false;
        }
        return true;
      }}
    ></WebViewWithRef>
  );
}
