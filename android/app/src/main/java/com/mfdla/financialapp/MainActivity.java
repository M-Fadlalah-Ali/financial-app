package com.mfdla.financialapp;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // جسر البصمة لقفل التطبيق (مغلق ع1 — 02_ui_spec_2.8.0 §3.3)
        registerPlugin(AppLockPlugin.class);
        // جسر الطباعة الأصلية للتقارير (2.32.0 — جولة سلامة البيانات
        // والتصدير). ولا يُمنع قطع الشاشة — بأمر المالك.
        registerPlugin(NativePrintPlugin.class);
    }
}
