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
                    catch (Exception ignored) { completion.failure(false); }
                }
                @Override public void onError(GetCredentialException error) {
                    completion.failure(error instanceof GetCredentialCancellationException);
                }
            });
    }

    static String extractIdToken(Credential credential) {
        if (!(credential instanceof CustomCredential)
            || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
            throw new IllegalArgumentException("Unexpected credential type");
        }
        // Use the typed SDK parser, never a guessed Bundle key or a raw token field.
        return GoogleIdTokenCredential.createFrom(((CustomCredential) credential).getData()).getIdToken();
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
