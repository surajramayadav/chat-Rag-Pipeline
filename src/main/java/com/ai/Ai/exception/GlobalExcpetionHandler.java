package com.ai.Ai.exception;

import com.ai.Ai.response.Response;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ControllerAdvice;

@ControllerAdvice
@Slf4j
public class GlobalExcpetionHandler {

    public ResponseEntity<Response<String>> handleAllExcpetion(Exception e){
        log.debug("=====================excpetion start ==================");
        log.debug(e.getMessage());
        log.debug("=====================excpetion end  ==================");
        Response<String> response=new Response<>(
                false,
                "failed due to exception",
                e.getMessage(),
                500
        );
        return new ResponseEntity<>(response, HttpStatus.INTERNAL_SERVER_ERROR);
    }
}
