
package com.ai.Ai.rag.service;

import lombok.extern.slf4j.Slf4j;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;

import org.springframework.ai.document.Document;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@Service
@Slf4j
public class DocumentLoad {

    public List<Document> loadDocument(MultipartFile file) {

        try {

            // 1. Validate uploaded file
            if (file == null || file.isEmpty()) {
                throw new IllegalArgumentException(
                        "Uploaded file is empty");
            }

            String filename = file.getOriginalFilename();

            log.info("Loading PDF: {}", filename);
            log.info("File size: {} bytes", file.getSize());
            log.info("Content type: {}", file.getContentType());

            // 2. Read uploaded PDF bytes
            byte[] pdfBytes = file.getBytes();

            // 3. Validate PDF signature
            if (pdfBytes.length < 5 ||
                    pdfBytes[0] != '%' ||
                    pdfBytes[1] != 'P' ||
                    pdfBytes[2] != 'D' ||
                    pdfBytes[3] != 'F' ||
                    pdfBytes[4] != '-') {

                throw new IllegalArgumentException(
                        "Invalid PDF file");
            }

            // 4. Load PDF using PDFBox
            try (PDDocument pdfDocument =
                         Loader.loadPDF(pdfBytes)) {

                // 5. Extract text from PDF
                PDFTextStripper pdfTextStripper =
                        new PDFTextStripper();

                String extractedText =
                        pdfTextStripper.getText(pdfDocument);

                if (extractedText == null ||
                        extractedText.isBlank()) {

                    throw new IllegalStateException(
                            "No text found in PDF");
                }

                log.info("PDF pages: {}",
                        pdfDocument.getNumberOfPages());

                log.info("Extracted text length: {}",
                        extractedText.length());

                // 6. Convert extracted text into Spring AI Document
                Document document = new Document(
                        extractedText,
                        Map.of(
                                "source",
                                filename != null ? filename : "unknown",
                                "totalPages",
                                pdfDocument.getNumberOfPages()
                        )
                );

                // 7. Return documents
                return List.of(document);
            }

        } catch (Exception e) {

            log.error("Error while loading PDF document", e);

            throw new RuntimeException(
                    "Failed to load PDF: " + e.getMessage(), e);
        }
    }
}
