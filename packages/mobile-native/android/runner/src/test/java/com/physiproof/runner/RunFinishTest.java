package com.physiproof.runner;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

public class RunFinishTest {
    @Test public void cancelResolvesEveryWaiterBeforeLateUploadAndCannotBeOverwritten() {
        RunFinish<String> finish = new RunFinish<>();
        List<String> replies = new ArrayList<>();
        finish.subscribe(value -> replies.add("first:" + value));
        finish.subscribe(value -> replies.add("second:" + value));
        assertTrue(replies.isEmpty());

        finish.resolve("cancelled");
        assertEquals(List.of("first:cancelled", "second:cancelled"), replies);
        finish.resolve("uploaded");
        finish.resolve("network error");
        finish.subscribe(value -> replies.add("late:" + value));
        assertEquals(List.of("first:cancelled", "second:cancelled", "late:cancelled"), replies);
    }

    @Test public void completedUploadResolvesOnce() {
        RunFinish<String> finish = new RunFinish<>();
        List<String> replies = new ArrayList<>();
        finish.subscribe(replies::add);
        finish.resolve("uploaded");
        finish.resolve("cancelled");
        assertEquals(List.of("uploaded"), replies);
    }
}
