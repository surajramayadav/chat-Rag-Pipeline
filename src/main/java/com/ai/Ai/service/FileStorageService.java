package com.ai.Ai.service;


import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class FileStorageService {

    private final Path uploadPath;

    public FileStorageService(
            @Value("${app.file.upload-dir}") String uploadDir) {

        this.uploadPath = Paths.get(uploadDir)
                .toAbsolutePath()
                .normalize();

        try {
            Files.createDirectories(uploadPath);
        } catch (IOException e) {
            throw new RuntimeException(
                    "Could not create upload directory", e);
        }
    }

    public String saveFile(MultipartFile file) {

        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("File is empty");
        }

        String fileId = UUID.randomUUID().toString();

        String originalName = Path.of(
                file.getOriginalFilename() == null
                        ? "document.pdf"
                        : file.getOriginalFilename()
        ).getFileName().toString();

        if (!originalName.toLowerCase().endsWith(".pdf")) {
            throw new IllegalArgumentException("Only PDF files allowed");
        }

        String storedName = fileId + ".pdf";

        try {
            Path destination = uploadPath.resolve(storedName)
                    .normalize();

            if (!destination.startsWith(uploadPath)) {
                throw new IllegalArgumentException("Invalid file path");
            }

            Files.copy(file.getInputStream(), destination);

            return fileId;

        } catch (IOException e) {
            throw new RuntimeException(
                    "Failed to save uploaded file", e);
        }
    }
}