package com.ai.Ai.rag.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.document.Document;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@Service
@Slf4j
public class RagIngestionService {

    @Autowired
    private DocumentLoad documentLoad;
    @Autowired
    private ChunkService chunkService;
    @Autowired
    private EmbeddingService embeddingService;
    @Autowired
    private VectorStorage vectorStorage;

    public void ingest(MultipartFile file){

        try{
            //Load Document
            List<Document> documents=documentLoad.loadDocument(file);
            log.info("================Document in text====================");
            log.info("documents"+documents);
            log.info("================Document in text====================");

            //Create Chunks
            List<Document> chunks=chunkService.chunkDocument(documents);
            log.info("================Document in chunk====================");
            log.info("chunks"+chunks);
            log.info("================Document in chunk====================");

            //Create embedding

            embeddingService.generateEmbeddings(chunks);

            // Store into vector db
            vectorStorage.saveChunks(chunks);

        }catch (Exception e){
            log.debug("Error in Rag Pipeline "+e.getMessage());
        }


    }
}
