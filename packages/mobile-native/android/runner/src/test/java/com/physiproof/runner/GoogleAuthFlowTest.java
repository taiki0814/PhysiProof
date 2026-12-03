package com.physiproof.runner;

import java.util.ArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;
import static org.junit.Assert.*;

public class GoogleAuthFlowTest {
    private static final String NONCE = "0123456789abcdef".repeat(4);

    @Test public void acceptsOnlyExactClientAndServerNonce() {
        assertTrue(GoogleAuthFlow.validInput(GoogleAuthFlow.CLIENT_ID, NONCE));
        for (Object client : new Object[]{null, 7, "", GoogleAuthFlow.CLIENT_ID + " ", "other.apps.googleusercontent.com"}) {
            assertFalse(GoogleAuthFlow.validInput(client, NONCE));
        }
        for (Object nonce : new Object[]{null, 7, "", NONCE.substring(1), NONCE + "0", NONCE.toUpperCase(),
                NONCE + "\n", "g".repeat(64), "０".repeat(64), "0".repeat(100000)}) {
            assertFalse(GoogleAuthFlow.validInput(GoogleAuthFlow.CLIENT_ID, nonce));
        }
    }

    @Test public void boundsCorrelationIdsWithoutCoercingJsonTypes() {
        assertTrue(GoogleAuthFlow.validId("00000000-0000-4000-8000-000000000001"));
        assertTrue(GoogleAuthFlow.validId("google:signin.request_1"));
        assertTrue(GoogleAuthFlow.validId("a".repeat(128)));
        for (Object id : new Object[]{null, 1, "", "a".repeat(129), "line\nbreak", "space id", "\"", "日本語"}) {
            assertFalse(GoogleAuthFlow.validId(id));
        }
    }

    @Test public void invalidNewRequestDoesNotCancelValidSelection() {
        Harness h = new Harness();
        RecordingReply first = h.signIn("first");
        RecordingReply invalid = new RecordingReply();
        h.flow.signIn("invalid", GoogleAuthFlow.CLIENT_ID, NONCE + "0", invalid);
        assertEquals(1, h.provider.calls.size());
        assertEquals(0, h.provider.calls.get(0).cancellations);
        assertEquals(GoogleAuthFlow.ERROR, invalid.error);
        h.provider.calls.get(0).completion.success("fixture-id-token");
        assertEquals("fixture-id-token", first.credential);
    }

    @Test public void cancelOnlyMatchesOriginalIdAndDiscardsLateAndReentrantCallbacks() {
        Harness h = new Harness();
        RecordingReply first = h.signIn("original-message-id");
        Call call = h.provider.calls.get(0);
        call.replyDuringCancel = true;
        assertFalse(h.flow.cancel("cancel-message-id"));
        assertFalse(h.flow.cancel("ORIGINAL-MESSAGE-ID"));
        assertFalse(h.flow.cancel(null));
        assertEquals(0, call.cancellations);
        assertTrue(h.flow.cancel("original-message-id"));
        assertFalse(h.flow.cancel("original-message-id"));
        assertEquals(1, call.cancellations);
        assertEquals(GoogleAuthFlow.CANCELLED, first.error);
        call.completion.success("late-fixture-id-token");
        call.completion.failure(false);
        assertEquals(1, first.replies);
        assertNull(first.credential);
    }

    @Test public void newSelectionSupersedesOldAndSettlesOnlyOnce() {
        Harness h = new Harness();
        RecordingReply first = h.signIn("first");
        RecordingReply second = h.signIn("second");
        Call old = h.provider.calls.get(0), current = h.provider.calls.get(1);
        assertEquals(GoogleAuthFlow.CANCELLED, first.error);
        assertEquals(1, old.cancellations);
        old.completion.success("old-fixture");
        old.completion.failure(true);
        assertEquals(0, second.replies);
        current.completion.success("current-fixture");
        current.completion.success("duplicate-fixture");
        current.completion.failure(false);
        assertEquals(1, second.replies);
        assertEquals("current-fixture", second.credential);
        assertEquals(NONCE, current.nonce);
    }

    @Test public void navigationCancelsBothKindsAndSameIdInNewGenerationCannotReceiveOldResult() {
        Harness h = new Harness();
        RecordingReply old = h.signIn("reused-id");
        Call stale = h.provider.calls.get(0);
        h.flow.pageChanged();
        assertEquals(1, stale.cancellations);
        assertEquals(0, old.replies);
        RecordingReply fresh = h.signIn("reused-id");
        stale.completion.success("old-page-fixture");
        stale.completion.failure(false);
        assertEquals(0, old.replies);
        assertEquals(0, fresh.replies);
        h.provider.calls.get(1).completion.success("new-page-fixture");
        assertEquals("new-page-fixture", fresh.credential);

        RecordingReply clear = new RecordingReply();
        h.flow.signOut("clear", clear);
        Call clearing = h.provider.calls.get(2);
        h.flow.pageChanged();
        clearing.completion.success(null);
        assertEquals(1, clearing.cancellations);
        assertEquals(0, clear.replies);
    }

    @Test public void destroyCancelsAndPreventsFutureRequestsAndReplies() {
        Harness h = new Harness();
        RecordingReply old = h.signIn("first");
        Call stale = h.provider.calls.get(0);
        h.flow.close();
        h.flow.close();
        stale.completion.success("destroyed-fixture");
        stale.completion.failure(false);
        assertEquals(1, stale.cancellations);
        assertEquals(0, old.replies);
        assertEquals(GoogleAuthFlow.ERROR, h.signIn("next").error);
        assertEquals(1, h.provider.calls.size());
    }

    @Test public void callbackCannotReturnAnythingToUntrustedPage() {
        Harness h = new Harness();
        RecordingReply reply = h.signIn("first");
        h.trusted.set(false);
        Call call = h.provider.calls.get(0);
        assertFalse(call.completion.isActive());
        call.completion.success("untrusted-fixture");
        call.completion.failure(false);
        assertEquals(0, reply.replies);
        assertEquals(GoogleAuthFlow.ERROR, h.signIn("untrusted").error);
        h.flow.pageChanged();
        assertEquals(1, call.cancellations);
    }

    @Test public void signOutCancelsSelectionAndWaitsForProviderClearWithoutRemovingAccounts() {
        Harness h = new Harness();
        RecordingReply selection = h.signIn("selection");
        RecordingReply clear = new RecordingReply();
        h.flow.signOut("clear", clear);
        Call clearing = h.provider.calls.get(1);
        assertNull(clearing.nonce); // The provider clear operation has no token/account input.
        assertEquals(GoogleAuthFlow.CANCELLED, selection.error);
        assertEquals(1, h.provider.calls.get(0).cancellations);
        h.provider.calls.get(0).completion.success("late-selection-fixture");
        assertEquals(0, clear.replies);
        assertFalse(h.flow.cancel("clear"));
        assertEquals(GoogleAuthFlow.ERROR, h.signIn("blocked").error);
        RecordingReply duplicateClear = new RecordingReply();
        h.flow.signOut("duplicate", duplicateClear);
        assertEquals(GoogleAuthFlow.ERROR, duplicateClear.error);
        assertEquals(2, h.provider.calls.size());
        clearing.completion.success(null);
        clearing.completion.failure(false);
        assertEquals(1, clear.replies);
        assertNull(clear.error);
        assertNull(clear.credential);
        h.signIn("after-clear");
        assertEquals(3, h.provider.calls.size());
    }

    @Test public void failuresAreGenericAndCancellationHasNoProviderDetails() {
        Harness h = new Harness();
        RecordingReply cancelled = h.signIn("cancelled");
        h.provider.calls.get(0).completion.failure(true);
        assertEquals(GoogleAuthFlow.CANCELLED, cancelled.error);
        RecordingReply failed = h.signIn("failed");
        h.provider.calls.get(1).completion.failure(false);
        assertEquals(GoogleAuthFlow.ERROR, failed.error);
        h.provider.throwOnStart = true;
        RecordingReply thrown = h.signIn("thrown");
        assertEquals(GoogleAuthFlow.ERROR, thrown.error);
        assertEquals(1, thrown.replies);
    }

    @Test public void exposesOnlyFixedErrorCategoriesAndIgnoresStaleFailure() {
        Harness h = new Harness();
        RecordingReply first = h.signIn("first");
        h.provider.calls.get(0).completion.failure("google_credential");
        assertEquals("google_credential", first.error);
        RecordingReply second = h.signIn("second");
        h.provider.calls.get(0).completion.failure("google_unknown");
        assertNull(second.error);
        h.provider.calls.get(1).completion.failure("private account/token");
        assertEquals(GoogleAuthFlow.ERROR, second.error);
    }

    @Test public void rejectsMissingAndOversizedProviderTokens() {
        for (String token : new String[]{null, "", "x".repeat(8001)}) {
            Harness h = new Harness();
            RecordingReply reply = h.signIn("bounds");
            h.provider.calls.get(0).completion.success(token);
            assertEquals(GoogleAuthFlow.ERROR, reply.error);
            assertNull(reply.credential);
            assertEquals(1, reply.replies);
        }
        Harness h = new Harness();
        RecordingReply atLimit = h.signIn("limit");
        h.provider.calls.get(0).completion.success("x".repeat(8000));
        assertEquals(8000, atLimit.credential.length());
        assertNull(atLimit.error);
    }

    private static final class Harness {
        final FakeProvider provider = new FakeProvider();
        final AtomicBoolean trusted = new AtomicBoolean(true);
        final GoogleAuthFlow flow = new GoogleAuthFlow(provider, trusted::get);
        RecordingReply signIn(String id) {
            RecordingReply reply = new RecordingReply();
            flow.signIn(id, GoogleAuthFlow.CLIENT_ID, NONCE, reply);
            return reply;
        }
    }

    private static final class RecordingReply implements GoogleAuthFlow.Reply {
        int replies;
        String credential, error;
        @Override public void success(String value) { replies++; credential = value; }
        @Override public void error(String value) { replies++; error = value; }
    }

    private static final class FakeProvider implements GoogleAuthFlow.Provider {
        final ArrayList<Call> calls = new ArrayList<>();
        boolean throwOnStart;
        @Override public void signIn(String nonce, GoogleAuthFlow.Completion completion) { start(nonce, completion); }
        @Override public void signOut(GoogleAuthFlow.Completion completion) { start(null, completion); }
        void start(String nonce, GoogleAuthFlow.Completion completion) {
            if (throwOnStart) throw new IllegalStateException("private provider details must not reach the bridge");
            Call call = new Call(nonce, completion);
            calls.add(call);
            completion.onCancel(() -> {
                call.cancellations++;
                if (call.replyDuringCancel) completion.success("reentrant-fixture");
            });
        }
    }

    private static final class Call {
        final String nonce;
        final GoogleAuthFlow.Completion completion;
        int cancellations;
        boolean replyDuringCancel;
        Call(String nonce, GoogleAuthFlow.Completion completion) { this.nonce = nonce; this.completion = completion; }
    }
}
