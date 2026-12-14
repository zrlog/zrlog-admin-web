package com.zrlog.admin.business.service;

import java.io.IOException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** References commit per article. Keep both URLs valid until the entire scan succeeds. */
final class AttachmentRename {
    private final Path source;
    private final Path destination;
    private final List<Path> files = new ArrayList<>();
    private final List<Path> directories = new ArrayList<>();

    private AttachmentRename(Path source, Path destination) {
        this.source = source;
        this.destination = destination;
    }

    private Path target(Path path) {
        return destination.resolve(source.relativize(path));
    }

    static AttachmentRename prepare(Path source, Path destination) throws IOException {
        var rename = new AttachmentRename(source, destination);
        if (Files.exists(destination, LinkOption.NOFOLLOW_LINKS)
                && Files.isSameFile(source, destination)) {
            throw new IOException("Source and destination identify the same file");
        }
        Files.walkFileTree(
                source,
                new SimpleFileVisitor<Path>() {
                    @Override
                    public FileVisitResult preVisitDirectory(
                            Path directory, BasicFileAttributes attributes) throws IOException {
                        Path copy = rename.target(directory);
                        if (!Files.isDirectory(copy, LinkOption.NOFOLLOW_LINKS))
                            Files.createDirectory(copy);
                        return FileVisitResult.CONTINUE;
                    }

                    @Override
                    public FileVisitResult visitFile(Path file, BasicFileAttributes attributes)
                            throws IOException {
                        if (!attributes.isRegularFile())
                            throw new IOException("Expected a regular attachment");
                        Path copy = rename.target(file);
                        if (Files.exists(copy, LinkOption.NOFOLLOW_LINKS)) {
                            // An earlier attempt may already have committed some references.
                            requireSameContent(file, copy);
                        } else {
                            Path temp = Files.createTempFile(copy.getParent(), ".rename-", ".tmp");
                            try {
                                Files.copy(
                                        file,
                                        temp,
                                        java.nio.file.StandardCopyOption.REPLACE_EXISTING,
                                        LinkOption.NOFOLLOW_LINKS,
                                        java.nio.file.StandardCopyOption.COPY_ATTRIBUTES);
                                if (!Files.isRegularFile(temp, LinkOption.NOFOLLOW_LINKS))
                                    throw new IOException("Attachment changed during copy");
                                Files.move(temp, copy);
                            } finally {
                                Files.deleteIfExists(temp);
                            }
                        }
                        rename.files.add(file);
                        return FileVisitResult.CONTINUE;
                    }

                    @Override
                    public FileVisitResult postVisitDirectory(Path directory, IOException failure)
                            throws IOException {
                        if (failure != null) throw failure;
                        rename.directories.add(directory);
                        return FileVisitResult.CONTINUE;
                    }
                });
        return rename;
    }

    private static void requireSameContent(Path original, Path copy) throws IOException {
        if (!Files.isRegularFile(original, LinkOption.NOFOLLOW_LINKS)
                || !Files.isRegularFile(copy, LinkOption.NOFOLLOW_LINKS)
                || Files.size(original) != Files.size(copy))
            throw new IOException("Attachment differs");
        try (var left = Files.newInputStream(original, LinkOption.NOFOLLOW_LINKS);
                var right = Files.newInputStream(copy, LinkOption.NOFOLLOW_LINKS)) {
            byte[] a = new byte[32768], b = new byte[32768];
            int n;
            do {
                n = left.readNBytes(a, 0, a.length);
                if (right.readNBytes(b, 0, b.length) != n || !Arrays.equals(a, 0, n, b, 0, n))
                    throw new IOException("Attachment differs");
            } while (n > 0);
        }
    }

    void finish() throws IOException {
        for (Path file : files) {
            requireSameContent(file, target(file));
            Files.delete(file);
        }
        // Never recursively remove a file added while articles were being updated.
        for (Path directory : directories) Files.delete(directory);
    }
}
