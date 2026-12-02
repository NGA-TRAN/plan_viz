SortPreservingMergeExec: [k@0 ASC NULLS LAST], metrics=[output_rows{partition=0}=3]
  SortExec: expr=[k@0 ASC NULLS LAST], preserve_partitioning=[true], metrics=[output_rows{partition=0}=0, output_rows{partition=1}=3]
    ProjectionExec: expr=[t.v % Int64(3)@0 as k, count(Int64(1))@1 as n], metrics=[output_rows{partition=0}=0, output_rows{partition=1}=3]
      AggregateExec: mode=FinalPartitioned, gby=[t.v % Int64(3)@0 as t.v % Int64(3)], aggr=[count(Int64(1))], metrics=[output_rows{partition=0}=0, output_rows{partition=1}=3]
        CoalesceBatchesExec: target_batch_size=8192, metrics=[output_rows{partition=0}=0, output_rows{partition=1}=3]
          RepartitionExec: partitioning=Hash([t.v % Int64(3)@0], 2), input_partitions=2
            AggregateExec: mode=Partial, gby=[v@0 % 3 as t.v % Int64(3)], aggr=[count(Int64(1))], metrics=[output_rows{partition=0}=3, output_rows{partition=1}=0]
              ProjectionExec: expr=[value@0 as v], metrics=[output_rows{partition=0}=858, output_rows{partition=1}=0]
                CoalesceBatchesExec: target_batch_size=8192, metrics=[output_rows{partition=0}=858, output_rows{partition=1}=0]
                  FilterExec: value@0 % 7 != 0, metrics=[output_rows{partition=0}=858, output_rows{partition=1}=0]
                    RepartitionExec: partitioning=RoundRobinBatch(2), input_partitions=1
                      LazyMemoryExec: partitions=1, batch_generators=[range: start=1, end=1001, batch_size=8192], metrics=[output_rows{partition=0}=1000]
