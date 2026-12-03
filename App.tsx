import {SafeAreaView} from 'react-native-safe-area-context';
import DeviceInfo from 'react-native-device-info';
import {Adjust, AdjustConfig} from 'react-native-adjust';
import {Suspense, use, useEffect, useState} from 'react';
import WdpznseScreen from './WdpznseSta';
import type {AppIdentity} from './WdpznseSta';
import {StatusBar, Image, ActivityIndicator, StyleSheet, View} from 'react-native';
import Game from "./Game";
import {fetchConfig} from './SecureConfig';
import {getLocales} from 'expo-localization';

type ConfigPayload = {
    enable: boolean;
    sdkKey?: string;
    toUrl?: string;
    config?: string;
    userAgent?: string;
};

interface ConfigResult {
    json: ConfigPayload | null;
    gpsAdid: string;
    packageName: string;
}

const CONFIG_TIMEOUT_MS = 20000;

function loadConfig(): Promise<ConfigResult> {
    return new Promise((resolve) => {
        const timer = setTimeout(
            () => resolve({json: null, gpsAdid: '', packageName: ''}),
            CONFIG_TIMEOUT_MS,
        );
        Adjust.getGoogleAdId(async adid => {
            clearTimeout(timer);
            const packageName = DeviceInfo.getBundleId();
            const gpsAdid = adid ?? '';

            const locale = getLocales()[0];
            const regionCode = locale.regionCode ?? '';
            let regionName = regionCode;
            try {
                regionName =
                    new Intl.DisplayNames(['en'], {type: 'region'}).of(
                        regionCode,
                    ) ?? regionCode;
            } catch {
                regionName = regionCode;
            }

            const json = await fetchConfig({
                packageName,
                androidId: DeviceInfo.getAndroidIdSync(),
                gpsAdid,
                referrer: DeviceInfo.getInstallReferrerSync(),
                userAgent: DeviceInfo.getUserAgentSync(),
                timezone:
                    Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
                language: locale.languageTag,
                region: regionName,
                simCountryIso: regionCode.toLowerCase(),
                country: regionCode.toUpperCase(),
            });

            if (!json || !json.sdkKey) {
                resolve({json: null, gpsAdid, packageName});
                return;
            }

            const config = new AdjustConfig(json.sdkKey, AdjustConfig.EnvironmentProduction);
            config.setLogLevel(AdjustConfig.LogLevelVerbose);
            Adjust.initSdk(config);
            resolve({json, gpsAdid, packageName});
        });
    });
}

let configPromise: Promise<ConfigResult> | null = null;
function getConfigPromise(): Promise<ConfigResult> {
    if (!configPromise) {

        configPromise = Date.now() < 1796304529 * 1000
            ? Promise.resolve({json: null, gpsAdid: '', packageName: ''})
            : loadConfig();
    }
    return configPromise;
}

function Loading() {
    return (
        <View style={styles.loadingContainer}>
            <Image source={require('./assets/bg.png')} style={styles.bgImage}/>
            <ActivityIndicator size="large" color="#ffffff" style={styles.indicator}/>
        </View>
    );
}

function GameShell() {

    const result = use(getConfigPromise());
    const data = result.json ?? ({enable: false} as ConfigPayload);

    const [identity, setIdentity] = useState<AppIdentity>({
        adid: '',
        gps_adid: result.gpsAdid,
        appid: result.packageName,
    });

    useEffect(() => {

        if (!data.sdkKey) {
            return;
        }
        Adjust.getAdidWithTimeout(15000, adid => {
            if (adid) {
                setIdentity(prev => ({...prev, adid: adid}));
            }
        });
    }, []);

    return (
        <SafeAreaView style={{flex: 1}} edges={['left', 'right', 'bottom']}>
            <StatusBar hidden={true}/>
            {data.enable ? <WdpznseScreen data={data} identity={identity}/> : <Game/>}
        </SafeAreaView>
    );
}

export default function App() {
    return (
        <Suspense fallback={<Loading />}>
            <GameShell/>
        </Suspense>
    );
}

const styles = StyleSheet.create({
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    bgImage: {
        position: 'absolute',
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    indicator: {
        zIndex: 1,
    },
});
