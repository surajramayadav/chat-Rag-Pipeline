package com.ai.Ai.rag.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.stereotype.Service;

import java.util.List;

@Slf4j
@Service
public class EmbeddingService {

    private EmbeddingModel embeddingModel;

    public EmbeddingService(EmbeddingModel embeddingModel){
        this.embeddingModel=embeddingModel;
    }

    public void generateEmbeddings(List<Document> chunks){
       try {
           if(chunks==null || chunks.isEmpty()){
               throw new Exception("chunk is null");
           }

           for(Document chunk:chunks){
               float[] embedding=embeddingModel.embed(chunk.getText());
               log.info("Original text: " + chunk.getText());

               log.info("Embedding dimensions: "
                       + embedding.length);

               log.info("Embedding values: "
                       + java.util.Arrays.toString(embedding));
           }
       }catch (Exception e) {
           log.debug("Error in embedding " +e.getMessage());
       }
    }
}
