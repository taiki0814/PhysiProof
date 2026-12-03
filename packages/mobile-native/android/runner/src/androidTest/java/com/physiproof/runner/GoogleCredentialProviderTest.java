package com.physiproof.runner;

import android.os.Bundle;
import android.util.Base64;
import androidx.credentials.CustomCredential;
import androidx.credentials.PasswordCredential;
import androidx.credentials.exceptions.GetCredentialUnknownException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.nio.charset.StandardCharsets;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Only synthetic, unsigned fixture data; never launches Google UI or uses a Google account. */
@RunWith(AndroidJUnit4.class)
public class GoogleCredentialProviderTest {
    @Test public void extractsOnlyTypedGoogleCustomCredential() {
        String fixture = encoded("{\"alg\":\"RS256\",\"typ\":\"JWT\"}") + "."
            + encoded("{\"sub\":\"fixture-user\",\"email\":\"fixture@example.invalid\"}") + ".fixture-signature";
        GoogleIdTokenCredential typed = new GoogleIdTokenCredential.Builder()
            .setId("fixture@example.invalid").setIdToken(fixture).build();
        CustomCredential response = new CustomCredential(GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL, typed.getData());
        assertEquals(fixture, GoogleCredentialProvider.extractIdToken(response));
        assertEquals(fixture, GoogleCredentialProvider.extractIdToken(new CustomCredential(
            GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_SIWG_CREDENTIAL, typed.getData())));
        assertThrows(IllegalArgumentException.class, () -> GoogleCredentialProvider.extractIdToken(
            new CustomCredential("unexpected-type", typed.getData())));
        assertThrows(IllegalArgumentException.class, () -> GoogleCredentialProvider.extractIdToken(
            new PasswordCredential("fixture-user", "fixture-password")));
        assertThrows(Exception.class, () -> GoogleCredentialProvider.extractIdToken(
            new CustomCredential(GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL, new Bundle())));
    }

    @Test public void categorizesErrorsWithoutDisclosingProviderText() {
        assertEquals("google_no_credential", GoogleCredentialProvider.errorCode(new NoCredentialException("private-account@example.invalid")));
        assertEquals("google_configuration", GoogleCredentialProvider.errorCode(new GetCredentialUnknownException("DEVELOPER_ERROR private fixture")));
        assertEquals("google_unknown", GoogleCredentialProvider.errorCode(new GetCredentialUnknownException("private token and account fixture")));
    }

    private static String encoded(String json) {
        return Base64.encodeToString(json.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }
}
