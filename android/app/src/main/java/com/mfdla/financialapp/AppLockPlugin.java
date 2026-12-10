package com.mfdla.financialapp;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * جسر البصمة لقفل التطبيق (مغلق ع1 — المواصفة 02_ui_spec_2.8.0 §3.3).
 *
 * منفذان فقط، بلا أي تخزين:
 *  - isBiometricAvailable(): هل البصمة مُجهّزة وقابلة للاستخدام؟
 *  - authenticate(reason): BiometricPrompt (بصمة أو قزحة) — نجاح/فشل.
 *
 * PIN هو الأصل والبصمة مفتاح راحة (§2 القرار 4)؛ لا شيء يُخزَّن هنا.
 */
@CapacitorPlugin(name = "AppLock")
public class AppLockPlugin extends Plugin {

    /** هل البصمة متاحة؟ لا استثناءات — كل حالة تُردّ سبباً مفهوماً. */
    @PluginMethod
    public void isBiometricAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context ctx = getContext();
            if (ctx == null) {
                ret.put("available", false);
                ret.put("reason", "no-context");
                call.resolve(ret);
                return;
            }
            BiometricManager bm = BiometricManager.from(ctx);
            int can = bm.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_WEAK);
            boolean available = can == BiometricManager.BIOMETRIC_SUCCESS;
            ret.put("available", available);
            if (!available) {
                switch (can) {
                    case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE:
                        ret.put("reason", "no-hardware"); break;
                    case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED:
                        ret.put("reason", "none-enrolled"); break;
                    case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE:
                        ret.put("reason", "hw-unavailable"); break;
                    default:
                        ret.put("reason", "not-available"); break;
                }
            }
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("available", false);
            ret.put("reason", "error");
            call.resolve(ret);
        }
    }

    /** طلب المصادقة بالبصمة. resolve عند النجاح، reject عند أي فشل. */
    @PluginMethod
    public void authenticate(PluginCall call) {
        String reason = call.getString("reason", "التطبيق المالي");
        Activity activity = getActivity();
        if (activity == null || !(activity instanceof FragmentActivity)) {
            call.reject("activity-unavailable");
            return;
        }
        try {
            FragmentActivity fa = (FragmentActivity) activity;
            BiometricManager bm = BiometricManager.from(fa);
            int can = bm.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_WEAK);
            if (can != BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject("biometric-not-available");
                return;
            }

            BiometricPrompt.AuthenticationCallback callback =
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(
                        BiometricPrompt.AuthenticationResult result) {
                        call.resolve(new JSObject());
                    }

                    @Override
                    public void onAuthenticationError(int code,
                        CharSequence errString) {
                        call.reject("biometric-failed");
                    }
                };

            BiometricPrompt prompt = new BiometricPrompt(fa,
                ContextCompat.getMainExecutor(fa), callback);
            BiometricPrompt.PromptInfo info =
                new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(activity.getString(R.string.app_name))
                    .setSubtitle(reason)
                    .setNegativeButtonText(
                        activity.getString(R.string.lock_use_pin))
                    .setAllowedAuthenticators(
                        BiometricManager.Authenticators.BIOMETRIC_WEAK)
                    .build();
            prompt.authenticate(info);
        } catch (Exception e) {
            call.reject("biometric-error");
        }
    }
}
