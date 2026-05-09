import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";

@Entity("处理历史记录")
export class 处理历史记录 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品ID!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  状态!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  备注!: string;

  @Column({ type: "bigint", nullable: true })
  曝光量!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  处理情况!: string;

  @Column({ type: "datetime", nullable: true })
  接收时间!: Date;

  @Column({ type: "bigint", nullable: true })
  十二小时前曝光量!: number;

  @Column({ type: "bigint", nullable: true })
  上一条曝光量!: number;

  @Column({ type: "bigint", nullable: true })
  前一天总曝光量!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  当天成交数量!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  当前余额!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  店铺名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  待发货!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  待收货!: string;

  @Column({ type: "datetime", nullable: true })
  处理时间!: Date;

  @Column({ type: "bigint", nullable: true })
  原事件ID!: number;
}
