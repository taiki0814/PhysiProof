package com.physiproof.runner;

import android.app.Activity;
import android.content.MutableContextWrapper;
import android.os.CancellationSignal;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.GetCredentialUnsupportedException;
import androidx.credentials.exceptions.GetCredentialInterruptedException;
import androidx.credentials.exceptions.NoCredentialException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/** Explicit Google button flow. Google authentication UI is owned by Credential Manager. */
final class GoogleCredentialProvider implements GoogleAuthFlow.Provider {
    private final Activity activity;

    GoogleCredentialProvider(Activity activity) { this.activity = activity; }

    @Override public void signIn(String nonce, GoogleAuthFlow.Completion completion) {
        CancellationSignal cancellation = new CancellationSignal();
        completion.onCancel(cancellation::cancel);
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(GoogleAuthFlow.CLIENT_ID)
            .setNonce(nonce).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        CredentialManager.create(activity).getCredentialAsync(new MutableContextWrapper(activity), request, cancellation,
            ContextCompat.getMainExecutor(activity), new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override public void onResult(GetCredentialResponse result) {
                    if (!completion.isActive()) return;
                    try { completion.success(extractIdToken(result.getCredential())); }
                    catch (Exception ignored) { completion.failure("google_credential"); }
                }
                @Override public void onError(GetCredentialException error) {
                    if (error instanceof GetCredentialCancellationException) completion.failure(true);
                    else completion.failure(errorCode(error));
                }
            });
    }

    static String extractIdToken(Credential credential) {
        if (!(credential instanceof CustomCredential)
            || !(GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())
                || GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_SIWG_CREDENTIAL.equals(credential.getType()))) {
            throw new IllegalArgumentException("Unexpected credential type");
        }
        // Use the typed SDK parser, never a guessed Bundle key or a raw token field.
        return GoogleIdTokenCredential.createFrom(((CustomCredential) credential).getData()).getIdToken();
    }

    static String errorCode(GetCredentialException error) {
        if (error instanceof NoCredentialException) return "google_no_credential";
        if (error instanceof GetCredentialProviderConfigurationException) return "google_provider";
        if (error instanceof GetCredentialUnsupportedException) return "google_unsupported";
        if (error instanceof GetCredentialInterruptedException) return "google_interrupted";
        // Inspect only known diagnostic markers; never return/log provider text,
        // account identifiers, tokens, or the exception itself.
        String message = error.getMessage();
        if (message != null && (message.contains("DEVELOPER_ERROR")
            || message.contains("Developer console is not set up correctly"))) return "google_configuration";
        return "google_unknown";
    }

    @Override public void signOut(GoogleAuthFlow.Completion completion) {
        CancellationSignal cancellation = new CancellationSignal();
        completion.onCancel(cancellation::cancel);
        CredentialManager.create(activity).clearCredentialStateAsync(new ClearCredentialStateRequest(), cancellation,
            ContextCompat.getMainExecutor(activity), new CredentialManagerCallback<Void, ClearCredentialException>() {
                @Override public void onResult(Void result) { completion.success(null); }
                @Override public void onError(ClearCredentialException error) { completion.failure(false); }
            });
    }
}
