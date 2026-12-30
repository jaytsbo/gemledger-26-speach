import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { syncSafeToSpendWidget, WidgetSafeToSpendPayload } from '../src/services/widgetBridge';
import { parseQuickAddDeepLinkParams, QUICK_ADD_DEEP_LINKS } from '../src/utils/deepLink';

const require = createRequire(import.meta.url);
const withAndroidQuickWidgets = require('../plugins/withAndroidQuickWidgets.js') as ((
  config: unknown,
) => unknown) & {
  WIDGET_DEEP_LINKS: { aiVoice: string; manual: string };
  buildWidgetLayoutXml: () => string;
  buildWidgetInfoXml: () => string;
  buildWidgetProviderKt: (pkg: string) => string;
  buildQuickVoiceTileKt: (pkg: string) => string;
  buildWidgetBridgeModuleKt: (pkg: string) => string;
  buildWidgetBridgePackageKt: (pkg: string) => string;
  registerWidgetBridgeInMainApplication: (contents: string, pkg: string) => string;
};

describe('Quick-add deep link parsing', () => {
  it('parses mode=ai&voice=1 as ai with autoStartVoice', () => {
    const result = parseQuickAddDeepLinkParams({ mode: 'ai', voice: '1' });
    assert.deepEqual(result, {
      initialMode: 'ai',
      autoStartVoice: true,
    });
    assert.equal(QUICK_ADD_DEEP_LINKS.aiVoice, 'gemledger://quick-add?mode=ai&voice=1');
  });

  it('forces ai and autoStartVoice when voice=true or voice=yes even without mode', () => {
    assert.deepEqual(parseQuickAddDeepLinkParams({ voice: 'true' }), {
      initialMode: 'ai',
      autoStartVoice: true,
    });
    assert.deepEqual(parseQuickAddDeepLinkParams({ voice: 'yes' }), {
      initialMode: 'ai',
      autoStartVoice: true,
    });
  });

  it('forces manual and disables autoStartVoice when editId is present', () => {
    const result = parseQuickAddDeepLinkParams({
      editId: 'tx-42',
      mode: 'ai',
      voice: '1',
    });
    assert.deepEqual(result, {
      initialMode: 'manual',
      autoStartVoice: false,
      editId: 'tx-42',
    });
  });

  it('normalizes array query parameters from Expo Router', () => {
    assert.deepEqual(
      parseQuickAddDeepLinkParams({ mode: ['ai', 'manual'], voice: ['1', '0'] }),
      {
        initialMode: 'ai',
        autoStartVoice: true,
      },
    );
    assert.deepEqual(parseQuickAddDeepLinkParams({ mode: ['ai'] }), {
      initialMode: 'ai',
      autoStartVoice: false,
    });
    assert.deepEqual(parseQuickAddDeepLinkParams({ editId: ['row-9'], voice: ['true'] }), {
      initialMode: 'manual',
      autoStartVoice: false,
      editId: 'row-9',
    });
  });

  it('defaults empty params to manual without autoStartVoice', () => {
    assert.deepEqual(parseQuickAddDeepLinkParams({}), {
      initialMode: 'manual',
      autoStartVoice: false,
    });
  });
});

describe('WidgetBridge safe-to-spend sync', () => {
  const samplePayload: WidgetSafeToSpendPayload = {
    dailyAllowance: 1200,
    remainingBudget: 18000,
    daysRemaining: 15,
    currency: 'TWD',
    hasBudget: true,
    updatedAt: '2026-12-30T06:00:00.000Z',
  };

  it('safely no-ops when native module is unavailable', () => {
    const synced = syncSafeToSpendWidget(samplePayload);
    assert.equal(synced, false);
  });

  it('serializes payload and invokes bridgeOverride.updateSafeToSpend', () => {
    const calls: string[] = [];
    const synced = syncSafeToSpendWidget(samplePayload, {
      updateSafeToSpend: (json: string) => {
        calls.push(json);
      },
    });
    assert.equal(synced, true);
    assert.equal(calls.length, 1);
    assert.deepEqual(JSON.parse(calls[0]), samplePayload);
  });

  it('returns false without throwing if native bridge throws', () => {
    const synced = syncSafeToSpendWidget(samplePayload, {
      updateSafeToSpend: () => {
        throw new Error('boom');
      },
    });
    assert.equal(synced, false);
  });
});

describe('withAndroidQuickWidgets Expo config plugin', () => {
  it('exports a plugin function with template builders', () => {
    assert.equal(typeof withAndroidQuickWidgets, 'function');
    assert.equal(
      withAndroidQuickWidgets.WIDGET_DEEP_LINKS.aiVoice,
      'gemledger://quick-add?mode=ai&voice=1',
    );
  });

  it('generates valid XML and Kotlin templates containing required symbols', () => {
    const pkg = 'com.gemledger.app';
    const layoutXml = withAndroidQuickWidgets.buildWidgetLayoutXml();
    const infoXml = withAndroidQuickWidgets.buildWidgetInfoXml();
    const providerKt = withAndroidQuickWidgets.buildWidgetProviderKt(pkg);
    const tileKt = withAndroidQuickWidgets.buildQuickVoiceTileKt(pkg);
    const moduleKt = withAndroidQuickWidgets.buildWidgetBridgeModuleKt(pkg);
    const packageKt = withAndroidQuickWidgets.buildWidgetBridgePackageKt(pkg);

    assert.match(layoutXml, /widget_allowance/);
    assert.match(layoutXml, /widget_btn_voice/);
    assert.match(layoutXml, /widget_btn_manual/);
    assert.match(infoXml, /@layout\/widget_safe_to_spend/);

    assert.match(providerKt, /class SafeToSpendWidgetProvider/);
    assert.match(providerKt, /gemledger:\/\/quick-add\?mode=ai&voice=1/);
    assert.match(providerKt, /gemledger:\/\/quick-add\?mode=manual/);
    assert.match(providerKt, /gemledger_widget/);
    assert.match(providerKt, /\$currency \$\{nf\.format/);

    assert.match(tileKt, /class QuickVoiceTileService/);
    assert.match(tileKt, /gemledger:\/\/quick-add\?mode=ai&voice=1/);
    assert.match(tileKt, /startActivityAndCollapse/);

    assert.match(moduleKt, /GemLedgerWidgetBridge/);
    assert.match(moduleKt, /fun updateSafeToSpend\(payloadJson: String\)/);
    assert.match(moduleKt, /ACTION_APPWIDGET_UPDATE/);

    assert.match(packageKt, /class WidgetBridgePackage/);
    assert.match(packageKt, /WidgetBridgeModule\(reactContext\)/);
  });

  it('idempotently registers WidgetBridgePackage in MainApplication.kt', () => {
    const sample = `package com.gemledger.app

class MainApplication {
  fun getPackages() =
    PackageList(this).packages.apply {
    }
}
`;
    const once = withAndroidQuickWidgets.registerWidgetBridgeInMainApplication(
      sample,
      'com.gemledger.app',
    );
    const twice = withAndroidQuickWidgets.registerWidgetBridgeInMainApplication(
      once,
      'com.gemledger.app',
    );
    assert.match(once, /import com\.gemledger\.app\.widgets\.WidgetBridgePackage/);
    assert.match(once, /add\(WidgetBridgePackage\(\)\)/);
    assert.equal(twice, once);
  });
});
