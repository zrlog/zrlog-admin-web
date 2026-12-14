package com.zrlog.admin.business.service;

import static org.junit.Assert.*;

import java.io.IOException;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class AttachmentRenameTest {
    @Rule public TemporaryFolder temp = new TemporaryFolder();

    @Test
    public void conflictingDestinationOrChangedSourceNeverGetsDeleted() throws Exception {
        var source = temp.newFile("a").toPath();
        var dest = source.resolveSibling("b");
        Files.writeString(source, "original");
        Files.writeString(dest, "existing");
        assertThrows(IOException.class, () -> AttachmentRename.prepare(source, dest));
        assertEquals("existing", Files.readString(dest));
        Files.writeString(dest, "original");
        var pending = AttachmentRename.prepare(source, dest);
        Files.writeString(source, "new data");
        assertThrows(IOException.class, pending::finish);
        assertEquals("new data", Files.readString(source));
        assertEquals("original", Files.readString(dest));
    }

    @Test
    public void nestedDirectoryKeepsNewFilesAndCanResume() throws Exception {
        var dir = temp.newFolder("source").toPath();
        var dest = dir.resolveSibling("dest");
        Files.createDirectory(dir.resolve("nested"));
        Files.writeString(dir.resolve("nested/test.txt"), "abc".repeat(50000));
        var pending = AttachmentRename.prepare(dir, dest);
        Files.writeString(dir.resolve("new.txt"), "later");
        assertThrows(IOException.class, pending::finish);
        assertEquals("later", Files.readString(dir.resolve("new.txt")));
        assertEquals("abc".repeat(50000), Files.readString(dest.resolve("nested/test.txt")));
        AttachmentRename.prepare(dir, dest).finish();
        assertFalse(Files.exists(dir));
        assertEquals("later", Files.readString(dest.resolve("new.txt")));
    }
}
