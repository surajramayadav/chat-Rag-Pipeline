package com.ai.Ai.rag.service;

import com.ai.Ai.rag.dto.QuestionRequest;
import com.ai.Ai.rag.dto.QuestionResponse;
import com.ai.Ai.response.Response;
import com.ai.Ai.service.FileStorageService;
import lombok.AllArgsConstructor;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
public class RagService {

    @Autowired
    private RagIngestionService ingestionService;

    @Autowired
    private FileStorageService fileStorageService;

    private final VectorStore vectorStore;
    private final ChatClient.Builder chatClientBuilder;


    public Response<String> uploadFile(MultipartFile file){

        try{
        if(file ==null || file.isEmpty()){
            Response<String> response=new Response<>(
                    false,
                    "file is not found",
                    "file not found",
                    404
            );
            log.debug("file is not found");
        }


            // save file into upload dir
            fileStorageService.saveFile(file);

            String fileName=file.getOriginalFilename();
            if(fileName==null ||
                    fileName.endsWith(".docx") ||
                    !fileName.endsWith(".pdf")||
                    fileName.endsWith(".txt")
            ){
                log.debug("file is not PDF");

                Response<String> response=new Response<>(
                        false,
                        "file is not PDF",
                        "file is not PDF",
                        404
                );

            }
            ingestionService.ingest(file);
            log.debug("File Successfull saved and rag pipeline started");

        }catch(Exception e){
            log.debug("Exception on file upload :"+e.getMessage());
        }

        return new Response<>(
                true,
                "File Successfull saved",
                "Started Rag pipeline",
                201
        );
    }


    public Response<QuestionResponse> askQuestion(QuestionRequest request){
        try {
            if(request.question ==null || request.question.isEmpty()){
                log.debug("Question is empty");
                throw new Exception("Question is empty");

            }

            // Step 1: Build ChatClient
            ChatClient chatClient=chatClientBuilder.build();

            // Step 2: Search PGVector
            List<Document> document =vectorStore.similaritySearch(SearchRequest.builder()
                            .query(request.question)
                            .topK(5)
                            .build());

            if(document ==null || document.isEmpty()){
                log.debug("Document is null not found result");
            }

            // Step 3: Extract context
            String context=document.stream()
                    .map(Document::getText)
                    .collect(Collectors.joining("\n\n"));

            log.info("data from rag search Context"+context);

            // Step 4: Extract source filenames
            List<String> sources = document.stream()
                    .map(doc -> doc.getMetadata().get("source"))
                    .filter(source -> source != null)
                    .map(Object::toString)
                    .distinct()
                    .toList();

            log.info("data from rag search Source"+sources);
            // Step 5: Send prompt to Grok

            String answer=chatClient.prompt().system(
                    """
                        You are an intelligent RAG assistant.

                        Answer the question using only the
                        provided document context.

                        If the answer is not available in
                        the context, say so clearly.

                        Never invent facts.
                        """
            )
                    .user(
                            """
                        DOCUMENT CONTEXT:

                        %s

                        USER QUESTION:

                        %s

                        Generate a clear and accurate answer.
                        """.formatted(context,request.question)
                    )
                    .call()
                    .content();
                log.info("llm response ",answer);

            return new Response<QuestionResponse>(
                    true,
                    "Result fetched Successfully",
                    new QuestionResponse(
                            request.question,
                            answer,
                            sources
                    ),
                    200
            );
        }catch(Exception e){
            log.debug("Error in Question "+e.getMessage());
            return new Response<>(
                    false,
                    e.getMessage(),
                    null,
                    404
            );
        }

    }
}
