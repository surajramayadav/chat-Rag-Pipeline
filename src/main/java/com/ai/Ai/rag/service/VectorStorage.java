package com.ai.Ai.rag.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@Slf4j
public class VectorStorage {
    private VectorStore vectorStore;

    public  VectorStorage(VectorStore vectorStore){
        this.vectorStore=vectorStore;
    }
    public void saveChunks(List<Document> chunks){
        try {
            if(chunks ==null|| chunks.isEmpty()){
                throw new Exception("Chunks not found");
            }
            // Spring AI generates embeddings internally
            // using your configured Hugging Face EmbeddingModel.

            vectorStore.add(chunks);
        }catch (Exception e){
            log.debug("Error in Vector db "+e.getMessage());
        }
    }

}
